// منصة مقاولون — O1, O2, O3 over HTTP, against the database (batch 47, migration 0288).
//
// What the doors DO — the takedown in the same statement, the restore, the routing — is
// 0120's. This file proves the ROUTES: anyone files (a guest too) and learns only the id; a
// filer cannot read the queue; the moderators are told; the queue pages newest first by
// status with both parties' NAMES and never a phone (pathwalk round 5, item 43); the verdict takes down and answers by name; the undo.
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
import { reportQueue } from '../../core/src/reports-admin.ts';
import type { Queryer } from '../../core/src/properties.ts';
import { fileReport } from '../../core/src/reports.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const MODERATOR = '+966552180115', REPORTER = '+966552180116', REPORTED = '+966552180117';
// The last two are the stranger pair of the routed test (0399): neither is tied to the moderator. Eight digits after the
// country code, so no scan reads them as a Saudi mobile.
const STRANGER_A = '+96656230191', STRANGER_B = '+96656230192';
// 0519: a SECOND moderator, tied to nobody, listed for the whole file. Decision W refuses a tied moderator only while another live moderator is
// free (and lets them decide, recorded, when none is), so without him the tied tests below would pass or fail by who else the database holds.
// The deadlock tests take him off and put him back. And the stranger pair of THOSE.
const FREE_MODERATOR = '+96656230193', STRANGER_C = '+96656230194', STRANGER_D = '+96656230195';
// Item 43: three more accounts for the card states (a reporter with a blank name, a deleted reporter, a reported party with a blank name), and the
// name of a fourth that has NO phone at all (`accounts.phone` is nullable): it is found by that name, since a phone cannot find it. Eight digits after
// the country code, as the pair above: no Saudi number has that length, so they can be nobody's.
const BLANK_NAME = '+96656230196', DELETED_REPORTER = '+96656230197', BLANK_REPORTED = '+96656230198';
const NO_PHONE_NAME = 'مبلّغ بلا هاتف';
// 0533: the customer of a project a moderator cancels (a contractor's account owns no project, so `reported` cannot be it); the same eight-digit shape.
const PROJECT_CUSTOMER = '+96656230199';
const PHONES = [MODERATOR, REPORTER, REPORTED, STRANGER_A, STRANGER_B, FREE_MODERATOR, STRANGER_C, STRANGER_D, BLANK_NAME, DELETED_REPORTER, BLANK_REPORTED, PROJECT_CUSTOMER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let moderator: Who, reporter: Who, reported: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM reports WHERE reported_id IN (SELECT id FROM accounts WHERE phone = ANY($1)) OR reporter_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM reports WHERE reported_id IN (SELECT id FROM accounts WHERE phone IS NULL AND name = $1) OR reporter_id IN (SELECT id FROM accounts WHERE phone IS NULL AND name = $1)', [NO_PHONE_NAME]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query("DELETE FROM outbox WHERE event_type = 'report.decided_in_conflict' AND payload->>'by' IN (SELECT id::text FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1) OR (phone IS NULL AND name = $2)', [PHONES, NO_PHONE_NAME]);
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
    const signIn = async (phone: string, name: string, isContractor: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (isContractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    moderator = await signIn(MODERATOR, 'مشرف', false); reporter = await signIn(REPORTER, 'مبلّغ', false); reported = await signIn(REPORTED, 'مُبلَّغ عنه', true);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [moderator.id]);
    const free = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [FREE_MODERATOR, 'مشرف حر'])).rows[0].id as string;
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [free]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [moderator.id, session]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const file = (app: Server, headers: Record<string, string>, body: object) => app.inject({ method: 'POST', url: '/api/v1/reports', headers, payload: body });
const queue = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/admin/reports${qs}`, headers: who.headers });
const one = (app: Server, who: Who, id: string) => app.inject({ method: 'GET', url: `/api/v1/admin/reports/${id}`, headers: who.headers });
const resolve = (app: Server, who: Who, id: string, body: object) => app.inject({ method: 'POST', url: `/api/v1/admin/reports/${id}/resolve`, headers: who.headers, payload: body });
const restore = (app: Server, who: Who, id: string, body: object = {}) => app.inject({ method: 'POST', url: `/api/v1/admin/reports/${id}/restore`, headers: who.headers, payload: body });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const freshMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'report_file' AND key = '127.0.0.1'");

describe('a report is filed (O1)', () => {
  test('signed in or a guest; the id only; not oneself; not nobody; the moderators are told; the address has a share', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query("DELETE FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator.id]); await owner!.query('COMMIT');
      const inboxBefore = 0;
      const mine = await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'profile', reason: 'spam', details: 'يرسل رسائل مكررة' });
      assert.equal(mine.statusCode, 200, mine.body); assert.deepEqual(Object.keys(mine.json()), ['id']);
      const { rows: [r] } = await owner!.query('SELECT reporter_id, reported_id, status FROM reports WHERE id = $1', [mine.json().id]);
      assert.deepEqual([r.reporter_id, r.reported_id, r.status], [reporter.id, reported.id, 'pending']);
      const guest = await file(app, WEB, { reportedUserId: reported.id, kind: 'ideaPhoto', reason: 'offensive', contentSummary: 'صورة' });
      assert.equal(guest.statusCode, 200, guest.body);
      assert.equal((await owner!.query('SELECT reporter_id FROM reports WHERE id = $1', [guest.json().id])).rows[0].reporter_id, null);
      assert.deepEqual(refusal(await file(app, reporter.headers, { reportedUserId: reporter.id, kind: 'profile', reason: 'spam' })), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual(refusal(await file(app, reporter.headers, { reportedUserId: NOWHERE, kind: 'profile', reason: 'spam' })), { status: 404, code: 'not_found' });
      assert.equal((await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'tiktok', reason: 'spam' })).statusCode, 400);
      assert.equal((await file(app, { ...APP, authorization: 'Bearer not-a-token' }, { reportedUserId: reported.id, kind: 'profile', reason: 'spam' })).statusCode, 401, 'a bad token filed as a guest');
      // The moderator was told ONCE for the two filings (0290: one notice per quarter hour, whatever
      // the filers do), and the filer reads nothing back.
      assert.equal(Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator.id])).rows[0].count), inboxBefore + 1, 'a moderator is told per filing');
      // A notice older than the quarter hour does not cover a new filing.
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      await owner!.query("UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator.id]); await owner!.query('COMMIT');
      assert.equal((await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'review', reason: 'spam' })).statusCode, 200);
      assert.equal(Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator.id])).rows[0].count), inboxBefore + 2, 'the quarter hour did not reopen');
      assert.deepEqual(refusal(await queue(app, reporter)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      // Core, as the control: a guest (no actor) files with no address and learns only the id.
      const viaCore = await withActor(pool!, { role: 'anon' }, (tx) => fileReport(tx, { reportedUserId: reported.id, kind: 'review', reason: 'scam' }, null));
      assert.equal(viaCore.outcome, 'filed');
      assert.equal((await owner!.query('SELECT reporter_id FROM reports WHERE id = $1', [(viaCore as { id: string }).id])).rows[0].reporter_id, null);
      // Ten an hour from one address, refusals included.
      await freshMeter();
      for (let i = 0; i < 10; i++) assert.equal((await file(app, WEB, { reportedUserId: reported.id, kind: 'profile', reason: 'spam', details: `${i}` })).statusCode, 200);
      const eleventh = await file(app, WEB, { reportedUserId: reported.id, kind: 'profile', reason: 'spam' });
      assert.deepEqual(refusal(eleventh), { status: 429, code: 'rate_limited' }); assert.equal(eleventh.headers['retry-after'], '3600');
    } finally { await app.close(); }
  });

  test('the texts are stored as the schema let them through, and past a cap cut between characters, never inside one (W-7a)', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      // At the schema's 500 by its own count (code points), 529 UTF-16 units: a slice to 500 kept half the
      // twenty-ninth emoji, which the driver wrote as U+FFFD, and dropped the rest without a word to the filer.
      const details = 'م'.repeat(471) + '😀'.repeat(29);
      const filed = await file(app, WEB, { reportedUserId: reported.id, kind: 'profile', reason: 'other', details });
      assert.equal(filed.statusCode, 200, filed.body);
      assert.equal((await owner!.query('SELECT details FROM reports WHERE id = $1', [filed.json().id])).rows[0].details, details);
      // Core called in-process, as the website's server code calls it, with no schema in front: one past the cap
      // loses the flag across it whole, where a slice left its first regional letter half-written.
      const viaCore = await withActor(pool!, { role: 'anon' }, (tx) => fileReport(tx, { reportedUserId: reported.id, kind: 'review', reason: 'spam',
        contentKey: 'a'.repeat(199) + '🇸🇦', contentSummary: 'ص'.repeat(999) + '😀' + 'ق' }, null));
      const { rows: [r] } = await owner!.query('SELECT content_key, content_summary FROM reports WHERE id = $1', [(viaCore as { id: string }).id]);
      assert.deepEqual([r.content_key, r.content_summary], ['a'.repeat(199), 'ص'.repeat(999) + '😀']);
    } finally { await app.close(); }
  });

  // Legal issue 20 (11 Dec 2026): a business that is not what it says it is has a reason of its own (0576; its row and words are
  // the reference seed's, from the app's Dart). Filed as production files it, it is stored by its wire name, the moderators are
  // told in their inbox, and their queue names it in the app's words. A reason nobody declared is still the schema's 400.
  test('«a fake business» (legal issue 20) is filed by its own name, the moderators are told, and the queue names it in the app\'s words', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query("DELETE FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator.id]); await owner!.query('COMMIT');
      const filed = await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'profile', reason: 'fakeBusiness', details: 'السجل التجاري المذكور لا يخص هذا النشاط' });
      assert.equal(filed.statusCode, 200, filed.body);
      const id = filed.json().id as string;
      assert.equal((await owner!.query('SELECT reason::text AS v FROM reports WHERE id = $1', [id])).rows[0].v, 'fakeBusiness');
      assert.equal(Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد' AND NOT read", [moderator.id])).rows[0].count), 1,
        'the moderator was not told in the inbox');
      const card = (await one(app, moderator, id)).json();
      assert.deepEqual([card.reason, card.reasonLabel], ['fakeBusiness', 'نشاط تجاري وهمي أو بيانات منشأة غير صحيحة']);
      const listed = (await queue(app, moderator, '?status=pending&limit=1')).json().items[0];
      assert.deepEqual([listed.id, listed.reasonLabel], [id, 'نشاط تجاري وهمي أو بيانات منشأة غير صحيحة']);
      assert.equal((await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'profile', reason: 'fakeShop' })).statusCode, 400);
    } finally { await app.close(); }
  });

  // E2E E6 (12 Dec 2026): «سبب آخر» names no reason of its own, so its words are the reason: ten characters at least (code points,
  // spaces at either end not counted). Refused by name before anything is written or metered; every other reason keeps them optional.
  test('«سبب آخر» with fewer than ten characters of words is a 400 naming `details`: nothing filed, nobody told, the share untouched; ten pass; other reasons need none', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const rows = async () => Number((await owner!.query('SELECT count(*) FROM reports WHERE reported_id = $1', [reported.id])).rows[0].count);
      const told = async () => Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'بلاغ جديد'", [moderator.id])).rows[0].count);
      const metered = async () => (await owner!.query("SELECT count(*)::int AS n FROM rate_limits WHERE scope = 'report_file' AND key = '127.0.0.1'")).rows[0].n as number;
      const before = { rows: await rows(), told: await told(), metered: await metered() };
      // No words, null, blank, nine letters padded with spaces, nine with an emoji counted once each.
      for (const details of [undefined, null, '', '          ', '   ' + 'تسعةأحرفx', '  ' + 'ب'.repeat(9) + '  ', 'ب'.repeat(8) + '😀']) {
        const body = details === undefined ? { reportedUserId: reported.id, kind: 'profile', reason: 'other' } : { reportedUserId: reported.id, kind: 'profile', reason: 'other', details };
        const res = await file(app, reporter.headers, body);
        assert.deepEqual(refusal(res), { status: 400, code: 'validation_failed', issues: ['details'] }, JSON.stringify(details));
      }
      assert.deepEqual({ rows: await rows(), told: await told(), metered: await metered() }, before, 'a refused «سبب آخر» wrote, told or metered something');
      // Ten characters pass, and so does any other reason with none.
      const ten = await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'profile', reason: 'other', details: ' ' + 'ب'.repeat(9) + '😀 ' });
      assert.equal(ten.statusCode, 200, ten.body);
      assert.equal((await owner!.query('SELECT details FROM reports WHERE id = $1', [ten.json().id])).rows[0].details, ' ' + 'ب'.repeat(9) + '😀 ');
      assert.equal((await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'profile', reason: 'spam' })).statusCode, 200, 'another reason needed words');
      assert.equal(await rows(), before.rows + 2);
      // Core called in-process, as the website's server code calls it: the same refusal with no schema in front.
      const viaCore = await withActor(pool!, { role: 'anon' }, (tx) => fileReport(tx, { reportedUserId: reported.id, kind: 'profile', reason: 'other', details: 'قصير' }, null));
      assert.deepEqual(viaCore, { outcome: 'details_required' });
    } finally { await app.close(); }
  });
});

describe('the queue, the verdict and its undo (O2, O3)', () => {
  test('newest first by status with both names; a takedown hides the content in the same statement; restore brings it back; refusals by name', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      // Something to take down: a portfolio photo of the reported contractor.
      const { rows: [photo] } = await owner!.query("INSERT INTO contractor_portfolio (account_id, image_url, ordinal, title) VALUES ($1, 'https://files.mokawlon.com/public/images/x.webp', 1, 'عمل') RETURNING id", [reported.id]);
      const about = (await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'ideaPhoto', reason: 'offensive', contentId: photo.id, contentSummary: 'صورة مسيئة' })).json().id as string;
      const p = (await queue(app, moderator, '?status=pending&limit=1')).json();
      assert.equal(p.items[0].id, about, 'pending is not newest first'); assert.ok(p.nextCursor);
      const row = p.items[0];
      assert.deepEqual([row.reporterName, row.reportedName, row.kindLabel, row.takedownAvailable, row.contentId], ['مبلّغ', 'مُبلَّغ عنه', 'صورة عمل', true, photo.id]);
      assert.ok(row.openAgainstReported >= 2);
      const p2 = (await queue(app, moderator, `?status=pending&limit=1&cursor=${encodeURIComponent(p.nextCursor)}`)).json();
      assert.notEqual(p2.items[0].id, about);
      assert.equal((await queue(app, moderator, '?cursor=garbage')).statusCode, 400);
      assert.deepEqual(refusal(await one(app, moderator, NOWHERE)), { status: 404, code: 'not_found' });
      // Refusals by name: nowhere; a kind with no takedown; a report naming no row.
      assert.deepEqual(refusal(await resolve(app, moderator, NOWHERE, { status: 'resolved' })), { status: 404, code: 'not_found' });
      const profileReport = (await queue(app, moderator, '?status=pending&limit=50')).json().items.find((x: { kind: string }) => x.kind === 'profile').id as string;
      assert.deepEqual(refusal(await resolve(app, moderator, profileReport, { status: 'resolved', takedown: true })), { status: 409, code: 'conflict', reason: 'takedown_unavailable' });
      assert.deepEqual(refusal(await resolve(app, reporter, about, { status: 'resolved' })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await restore(app, moderator, about)), { status: 409, code: 'conflict', reason: 'restore_nothing' });
      // The takedown, in the same statement as the verdict.
      const done = await resolve(app, moderator, about, { status: 'resolved', note: 'أزيلت الصورة', takedown: true });
      assert.equal(done.statusCode, 200, done.body);
      assert.deepEqual([done.json().report.status, done.json().report.tookDown, done.json().report.resolvedBy], ['resolved', true, moderator.id]);
      assert.equal((await owner!.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [photo.id])).rows[0].is_hidden, true, 'the photo is still shown');
      assert.ok(!(await queue(app, moderator, '?status=pending&limit=50')).json().items.some((x: { id: string }) => x.id === about));
      assert.ok((await queue(app, moderator, '?status=resolved')).json().items.some((x: { id: string }) => x.id === about));
      // And back.
      const back = await restore(app, moderator, about, { note: 'أعيدت' });
      assert.equal(back.statusCode, 200, back.body); assert.equal(back.json().report.status, 'dismissed');
      assert.equal((await owner!.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [photo.id])).rows[0].is_hidden, false, 'the photo did not come back');
      // Core control: nothing for an un-elevated actor.
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [reporter.id])).rows[0].id as string;
      assert.equal((await withActor(pool!, { role: 'user', accountId: reporter.id, sessionId: session }, (tx) => reportQueue(tx, {}))).items.length, 0);
    } finally { await app.close(); }
  });
});

describe('a project a moderator CANCELLED is not restored (0533, MC-S2)', () => {
  test('the takedown of a published project cancels it (it is hidden and marked, one clock) and its restore is a 409 `restore_cancelled`, never a 500 naming the project CHECK, with nothing un-hidden; a takedown that only HID a project (a completed one) is restored as before', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const customer = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [PROJECT_CUSTOMER, 'عميل مشروع'])).rows[0].id as string;
      const project = async (status: string): Promise<string> => (await owner!.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at)
         VALUES ($1, $2, 'ترميم فيلا', $3::request_status, now() - interval '1 day', now() - interval '1 day', CASE WHEN $3 = 'completed' THEN now() END) RETURNING id`,
        [customer, `r534-${status}-${process.pid}`, status])).rows[0].id as string;
      const reportOn = async (id: string): Promise<string> => (await file(app, reporter.headers, { reportedUserId: customer, kind: 'askedService', reason: 'offensive', contentId: id, contentSummary: 'محتوى مسيء' })).json().id as string;
      const rowOf = async (id: string) => (await owner!.query('SELECT status::text AS status, deleted_at IS NOT NULL AS hidden, cancelled_by_moderator_at IS NOT NULL AS marked FROM requests WHERE id = $1', [id])).rows[0];
      const open = await project('open'), rep = await reportOn(open);
      const done = await resolve(app, moderator, rep, { status: 'resolved', takedown: true });
      assert.equal(done.statusCode, 200, done.body);
      assert.deepEqual(await rowOf(open), { status: 'closed', hidden: true, marked: true }, 'the takedown of a published project is a cancel');
      // The restore: refused by name, as every refusal of this door is a 409 conflict; the project CHECK is a backstop and never what answers.
      const refused = await restore(app, moderator, rep);
      assert.deepEqual(refusal(refused), { status: 409, code: 'conflict', reason: 'restore_cancelled' });
      assert.doesNotMatch(refused.body, /requests_cancelled_by_moderator|violates check/i, 'the answer names the CHECK');
      assert.deepEqual(await rowOf(open), { status: 'closed', hidden: true, marked: true }, 'the refused restore un-hid the project');
      assert.equal((await owner!.query('SELECT took_down FROM reports WHERE id = $1', [rep])).rows[0].took_down, true, 'the report was put back');
      // CONTROL: a completed project is only hidden by its takedown, and it comes back.
      const completed = await project('completed'), rep2 = await reportOn(completed);
      assert.equal((await resolve(app, moderator, rep2, { status: 'resolved', takedown: true })).statusCode, 200);
      assert.deepEqual(await rowOf(completed), { status: 'completed', hidden: true, marked: false });
      assert.equal((await restore(app, moderator, rep2)).statusCode, 200);
      assert.deepEqual(await rowOf(completed), { status: 'completed', hidden: false, marked: false });
    } finally { await app.close(); }
  });
});

describe('a moderator tied to a party is told up front that another moderator decides the report (0399)', () => {
  test('O2 and its one row carry routed: true where the signed-in moderator is tied, false beside it; the press the card no longer offers is refused in the words the flag stands for; a verdict that works answers routed: false', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const stranger = async (phone: string): Promise<string> =>
        (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, 'غريب'])).rows[0].id as string;
      const [a, b] = [await stranger(STRANGER_A), await stranger(STRANGER_B)];
      const insert = async (by: string, about: string): Promise<string> =>
        (await owner!.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'تدقيق') RETURNING id", [by, about])).rows[0].id as string;
      // The tie is the MODERATOR's own act: they reported A. A report about A by anyone is then theirs to refuse. It is A, not
      // the pair every other test here reports about, so the tie outlives this test without refusing the next one's verdict.
      await insert(moderator.id, a);
      const tied = await insert(reporter.id, a);
      const free = await insert(reporter.id, b);
      const items = (await queue(app, moderator, '?status=pending&limit=50')).json().items as { id: string; routed: boolean }[];
      assert.equal(items.find((x) => x.id === tied)?.routed, true, 'the queue does not say the tied report is another moderator\'s');
      assert.equal(items.find((x) => x.id === free)?.routed, false);
      assert.equal((await one(app, moderator, tied)).json().routed, true);
      assert.equal((await one(app, moderator, free)).json().routed, false);
      // The flag and the door say the same: the press is refused as routed, and the report is still waiting.
      assert.deepEqual(refusal(await resolve(app, moderator, tied, { status: 'dismissed' })), { status: 409, code: 'conflict', reason: 'routed' });
      assert.equal((await one(app, moderator, tied)).json().status, 'pending');
      // And the other one is decided, its answer not routed.
      const done = await resolve(app, moderator, free, { status: 'dismissed' });
      assert.equal(done.statusCode, 200, done.body);
      assert.equal(done.json().report.routed, false);
    } finally { await app.close(); }
  });

  test('core: the page carries routed for an elevated moderator, and for nobody else a page at all', async (t) => {
    if (needDb(t)) return;
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id as string;
    const page = await withActor(pool!, { role: 'moderator', accountId: moderator.id, sessionId: session }, (tx) => reportQueue(tx, { limit: 50 }));
    assert.ok(page.items.length > 0 && page.items.every((x) => typeof x.routed === 'boolean'), 'a row came back without the flag');
  });
});

describe('a moderator tied to a party decides ONLY when no other moderator is free, and says so up front (0519)', () => {
  test('O2 and its one row carry inConflict (not routed) at deadlock; the press is let through and recorded; a free moderator brings the refusal back', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    // The moderators are global to the database: take every live one but the signed-in moderator off for the test and put them back, so
    // the tied moderator is the only live moderator and the state is a deadlock whatever the other files left listed.
    const others = (await owner!.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> $1 RETURNING account_id', [moderator.id]))
      .rows.map((r) => r.account_id as string);
    try {
      const stranger = async (phone: string): Promise<string> =>
        (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, 'غريب'])).rows[0].id as string;
      const [c, d] = [await stranger(STRANGER_C), await stranger(STRANGER_D)];
      const insert = async (by: string, about: string): Promise<string> =>
        (await owner!.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'تدقيق') RETURNING id", [by, about])).rows[0].id as string;
      await insert(moderator.id, c);                                   // the moderator reported C: their own act, so a report about C is a tie
      const tied = await insert(reporter.id, c);
      const free = await insert(reporter.id, d);
      type Card = { id: string; routed: boolean; inConflict: boolean; decidedInConflict: boolean };
      const items = (await queue(app, moderator, '?status=pending&limit=50')).json().items as Card[];
      const card = (id: string): Card | undefined => items.find((x) => x.id === id);
      assert.deepEqual([card(tied)?.routed, card(tied)?.inConflict, card(tied)?.decidedInConflict], [false, true, false], 'alone, the tied report is decidable despite the tie, and says so');
      assert.deepEqual([card(free)?.routed, card(free)?.inConflict], [false, false], 'a report the moderator is not tied to says neither');
      const one1 = (await one(app, moderator, tied)).json() as Card;
      assert.deepEqual([one1.routed, one1.inConflict, one1.decidedInConflict], [false, true, false]);
      // The press is let through, and the answer already carries the record.
      const done = await resolve(app, moderator, tied, { status: 'resolved', note: 'تم' });
      assert.equal(done.statusCode, 200, done.body);
      assert.equal(done.json().report.decidedInConflict, true);
      assert.equal(done.json().report.status, 'resolved');
      assert.equal((await owner!.query('SELECT decided_in_conflict_at IS NOT NULL AS v FROM reports WHERE id = $1', [tied])).rows[0].v, true);
      assert.equal((await owner!.query("SELECT count(*)::int AS n FROM outbox WHERE event_type = 'report.decided_in_conflict' AND aggregate_id = $1", [tied])).rows[0].n, 1);
      // The one that is not tied is decided as ever: nothing recorded.
      const plain = await resolve(app, moderator, free, { status: 'dismissed' });
      assert.equal(plain.statusCode, 200, plain.body);
      assert.equal(plain.json().report.decidedInConflict, false);
      // A free moderator is listed again: the same tie is routed away again, in the words the flag stands for, and nothing is written.
      await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [others]);
      const second = await insert(reporter.id, c);
      const after = (await one(app, moderator, second)).json() as Card;
      assert.deepEqual([after.routed, after.inConflict], [true, false], 'with a free moderator the card is routed again');
      assert.deepEqual(refusal(await resolve(app, moderator, second, { status: 'dismissed' })), { status: 409, code: 'conflict', reason: 'routed' });
      assert.equal((await owner!.query('SELECT decided_in_conflict_at IS NOT NULL AS v FROM reports WHERE id = $1', [second])).rows[0].v, false);
    } finally {
      await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [others]);
      await app.close();
    }
  });

  test('a moderator who is himself the reported party never decides: the card says party (and routed), the press is a 409 «party», alone or beside a free moderator, and nothing is written', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    const others = (await owner!.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> $1 RETURNING account_id', [moderator.id]))
      .rows.map((r) => r.account_id as string);
    try {
      const about = (await owner!.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'تدقيق') RETURNING id", [reporter.id, moderator.id])).rows[0].id as string;
      type Card = { id: string; routed: boolean; inConflict: boolean; party: boolean; status: string };
      for (const state of ['alone', 'beside a free moderator']) {
        if (state !== 'alone') await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [others]);
        const items = (await queue(app, moderator, '?status=pending&limit=50')).json().items as Card[];
        const row = items.find((x) => x.id === about);
        assert.deepEqual([row?.party, row?.routed, row?.inConflict], [true, true, false], `${state}: the queue`);
        const single = (await one(app, moderator, about)).json() as Card;
        assert.deepEqual([single.party, single.routed, single.inConflict], [true, true, false], `${state}: the one row`);
        assert.deepEqual(refusal(await resolve(app, moderator, about, { status: 'dismissed' })), { status: 409, code: 'conflict', reason: 'party' }, state);
        assert.equal((await one(app, moderator, about)).json().status, 'pending', `${state}: a refused press changed the report`);
        assert.equal((await owner!.query('SELECT decided_in_conflict_at IS NOT NULL AS v FROM reports WHERE id = $1', [about])).rows[0].v, false);
      }
    } finally {
      await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [others]);
      await app.close();
    }
  });

  test('the «decided while tied» line belongs to the decision that STANDS: a free moderator who decides the report again takes it off the card (the column keeps the fact), and a tied decision at deadlock puts it back (P-3)', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    const others = (await owner!.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> $1 RETURNING account_id', [moderator.id]))
      .rows.map((r) => r.account_id as string);
    try {
      // (the deadlock test above may have made this stranger already: the same account serves)
      const stranger = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) ON CONFLICT (phone) DO UPDATE SET name = excluded.name RETURNING id', [STRANGER_C, 'غريب'])).rows[0].id as string;
      const insert = async (by: string, about: string): Promise<string> =>
        (await owner!.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'تدقيق') RETURNING id", [by, about])).rows[0].id as string;
      await insert(moderator.id, stranger);                            // the moderator reported the stranger: a report about the stranger is a tie
      const R = await insert(reporter.id, stranger);
      const card = async (): Promise<{ status: string; decidedInConflict: boolean; resolvedBy: string | null }> => (await one(app, moderator, R)).json();
      const column = async (): Promise<boolean> => (await owner!.query('SELECT decided_in_conflict_at IS NOT NULL AS v FROM reports WHERE id = $1', [R])).rows[0].v;
      // 1. The tied moderator, alone, decides at deadlock: the card says it.
      assert.equal((await resolve(app, moderator, R, { status: 'resolved', note: 'تم' })).statusCode, 200);
      assert.deepEqual([(await card()).status, (await card()).decidedInConflict, await column()], ['resolved', true, true]);
      // 2. A free moderator (listed again, on a live elevation) decides the same report again: his decision stands, and it was not made while tied.
      const free = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [FREE_MODERATOR])).rows[0].id as string;
      const freeSession = (await owner!.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [free])).rows[0].id as string;
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [free, freeSession]);
      await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = $1', [free]);
      await withActor(pool!, { role: 'moderator', accountId: free, sessionId: freeSession },
        (tx) => tx.query("SELECT report_resolve($1, 'dismissed'::report_status, 'مشرف حر')", [R]));
      const after = await card();
      assert.deepEqual([after.status, after.resolvedBy === free, after.decidedInConflict], ['dismissed', true, false], 'the line stayed under a free moderator\'s decision');
      assert.equal(await column(), true, 'the column keeps the fact that a tied decision was once made');
      // 3. Deadlock again (the free moderator is taken off) and the tied moderator decides it again: the standing decision is the tied one's.
      await owner!.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [free]);
      assert.equal((await resolve(app, moderator, R, { status: 'dismissed', note: 'مرة أخرى' })).statusCode, 200);
      assert.deepEqual([(await card()).resolvedBy === moderator.id, (await card()).decidedInConflict], [true, true]);
      // 4. And a reopen puts the report back in the queue: nothing is said of a decision that no longer stands.
      assert.equal((await resolve(app, moderator, R, { status: 'pending' })).statusCode, 200);
      assert.deepEqual([(await card()).status, (await card()).decidedInConflict, await column()], ['pending', false, true]);
    } finally {
      await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [others]);
      await app.close();
    }
  });

  test('core: every row carries all three flags, true or false, for an elevated moderator', async (t) => {
    if (needDb(t)) return;
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id as string;
    const page = await withActor(pool!, { role: 'moderator', accountId: moderator.id, sessionId: session }, (tx) => reportQueue(tx, { limit: 50 }));
    assert.ok(page.items.length > 0 && page.items.every((x) => typeof x.inConflict === 'boolean' && typeof x.decidedInConflict === 'boolean' && typeof x.party === 'boolean'), 'a row came back without a flag');
  });
});

describe('a moderator tied to a party is refused on both doors (0387, 0400)', () => {
  test('resolve and restore answer the same 409 «routed» for a moderator who reported the reported party; untied, the restore goes through', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      // A photograph of the reported contractor, reported by the reporter, taken down — by the database's own statement, as the
      // moderator who was not tied did it (O3 above), so there is something for the tied one to put back.
      const { rows: [photo] } = await owner!.query("INSERT INTO contractor_portfolio (account_id, image_url, ordinal, title) VALUES ($1, 'https://files.mokawlon.com/public/images/y.webp', 2, 'عمل آخر') RETURNING id", [reported.id]);
      const about = (await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'ideaPhoto', reason: 'offensive', contentId: photo.id, contentSummary: 'صورة مسيئة' })).json().id as string;
      const done = await resolve(app, moderator, about, { status: 'resolved', note: 'أزيلت الصورة', takedown: true });
      assert.equal(done.statusCode, 200, done.body);
      // The moderator's own act ties them to the reported party: a report they filed about it. Removed again below, whatever happens.
      const tie = (await owner!.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'مشي') RETURNING id", [moderator.id, reported.id])).rows[0].id as string;
      try {
        const before = (await owner!.query('SELECT status::text AS status, resolved_by, took_down FROM reports WHERE id = $1', [about])).rows[0];
        assert.deepEqual(refusal(await restore(app, moderator, about)), { status: 409, code: 'conflict', reason: 'routed' });
        assert.deepEqual(refusal(await resolve(app, moderator, about, { status: 'dismissed' })), { status: 409, code: 'conflict', reason: 'routed' }, 'the other door says the same');
        assert.deepEqual((await owner!.query('SELECT status::text AS status, resolved_by, took_down FROM reports WHERE id = $1', [about])).rows[0], before, 'a refused door changed the report');
        assert.equal((await owner!.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [photo.id])).rows[0].is_hidden, true, 'a refused restore put the photograph back');
      } finally { await owner!.query('DELETE FROM reports WHERE id = $1', [tie]); }
      // CONTROL: with the tie gone, the same restore by the same moderator goes through.
      const back = await restore(app, moderator, about);
      assert.equal(back.statusCode, 200, back.body); assert.equal(back.json().report.status, 'dismissed');
      assert.equal((await owner!.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [photo.id])).rows[0].is_hidden, false);
    } finally { await app.close(); }
  });
});

describe('the pictures a report holds (REPORT-HOLD, 0370/0371)', () => {
  test('a project edited under an open report: O2\'s row and its one row carry the dropped picture; another report none; closed, none', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [reported.id])).rows[0].id as string;
      const asReported = <T>(fn: (tx: Queryer) => Promise<T>) => withActor(pool!, { role: 'user', accountId: reported.id, sessionId: session }, fn);
      // A picture through U1 and U2, as 0233 makes one.
      const picture = async (): Promise<{ id: string; url: string }> => {
        const s = (await asReported((tx) => tx.query("SELECT * FROM upload_sign('public_image', 'image/webp', 512)"))).rows[0];
        const key = (await owner!.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0].public_key as string;
        const done = (await asReported((tx) => tx.query('SELECT * FROM upload_complete($1, 512, $2, $3)', [s.id, 'image/webp', `https://files.mokawlon.com/${key}`]))).rows[0];
        assert.equal(done.outcome, 'done');
        return { id: String(s.id), url: String(done.url) };
      };
      const [a, b] = [await picture(), await picture()];
      assert.equal((await asReported((tx) => tx.query("SELECT * FROM portfolio_add($1::uuid[], 'مشروع مبلغ عنه', 'تفاصيل')", [[a.id, b.id]]))).rows[0].outcome, 'added');
      const project = (await owner!.query("SELECT id FROM contractor_portfolio WHERE account_id = $1 AND title = 'مشروع مبلغ عنه'", [reported.id])).rows[0].id as string;
      const about = (await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'ideaPhoto', reason: 'offensive', contentId: project })).json().id as string;
      const other = (await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'profile', reason: 'scam' })).json().id as string;
      assert.equal((await asReported((tx) => tx.query('SELECT * FROM portfolio_photos_put($1, $2::jsonb)', [project, JSON.stringify([{ upload: a.id }])]))).rows[0].outcome, 'set');
      const items = (await queue(app, moderator, '?status=pending&limit=50')).json().items as { id: string; heldPhotos: string[] }[];
      assert.deepEqual(items.find((x) => x.id === about)?.heldPhotos, [b.url], 'the queue row does not carry the held picture');
      assert.deepEqual(items.find((x) => x.id === other)?.heldPhotos, [], 'a report on something else carries one');
      assert.deepEqual((await one(app, moderator, about)).json().heldPhotos, [b.url]);
      const closed = await resolve(app, moderator, about, { status: 'dismissed' });
      assert.equal(closed.statusCode, 200, closed.body);
      assert.deepEqual(closed.json().report.heldPhotos, [], 'a closed report still carries its pictures');
      assert.deepEqual((await one(app, moderator, about)).json().heldPhotos, []);
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// Pathwalk round 5, item 43. The moderator's report card names the reporter and the reported party by NAME and shows no phone: O2 (the
// queue) and O3 (the verdict's and the undo's answer) share one row, and both used to carry `reporterPhone` and `reportedPhone`. The wrong
// picks these fixtures are built to catch: a phone still in the row (under its old key OR another); the reporter's name read from the
// REPORTED side (the two names differ in every state that has both); a blank name read as «no account» (blank and guest differ); and a
// join on the wrong side (the guest report, which has no reporter, still shows the reported party's name under it).
// ---------------------------------------------------------------------------------------------------------------------------------
describe('a report card names its people and carries no phone (pathwalk r5, item 43)', () => {
  // The wire's keys of one row, written out: not read from core or the route, so a key that comes or goes is a change HERE.
  const ROW_KEYS = ['contentId', 'contentKey', 'contentSummary', 'decidedInConflict', 'details', 'filedAt', 'heldPhotos', 'id', 'inConflict', 'kind', 'kindLabel',
    'openAgainstReported', 'party', 'reason', 'reasonLabel', 'reportedId', 'reportedName', 'reporterId', 'reporterName', 'resolutionNote', 'resolvedAt', 'resolvedBy',
    'routed', 'status', 'takedownAvailable', 'tookDown', 'tookDownAt'].sort();
  type Row = Record<string, unknown>;
  type State = { label: string; reporterId: string | null; reportedId: string | null; reporterName: string | null; reportedName: string | null; id?: string };

  /** No body, on any page, carries any phone this file made: the number whole, or its national part under any key. */
  const noPhone = (body: string, where: string): void => {
    for (const p of PHONES) {
      assert.ok(!body.includes(p) && !body.includes(p.slice(4)), `${where}: the body carries ${p.slice(0, 7)}…`);
    }
  };
  /** The cards of `ids` in one tab, found by paging with the route's own cursor, so a crowded queue cannot hide one. Every page's body is read for a phone. */
  const cardsOf = async (app: Server, ids: string[], status: 'pending' | 'resolved' | 'dismissed'): Promise<Map<string, Row>> => {
    const found = new Map<string, Row>();
    let more = '';
    for (let page = 0; page < 30 && found.size < ids.length; page++) {
      const res = await queue(app, moderator, `?status=${status}&limit=50${more}`);
      assert.equal(res.statusCode, 200, res.body);
      noPhone(res.body, `the ${status} queue`);
      const j = res.json() as { items: Row[]; nextCursor: string | null };
      for (const it of j.items) if (ids.includes(it.id as string)) found.set(it.id as string, it);
      if (!j.nextCursor) break;
      more = `&cursor=${encodeURIComponent(j.nextCursor)}`;
    }
    return found;
  };
  const account = async (phone: string | null, name: string): Promise<string> => {
    if (phone !== null) return (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
    // An account with no phone is one the loader wrote from a document whose number never normalised (0020: only the ETL may), so it is made in ETL mode.
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.role','etl',true)");
      const id = (await owner!.query("INSERT INTO accounts (phone, legacy_phone, name, is_canary) VALUES (NULL, 'no-phone-pwr5-43', $1, true) RETURNING id", [name])).rows[0].id as string;
      await owner!.query('COMMIT');
      return id;
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  };

  test('every card state, in O2\'s pending tab and its closed tab and in O3\'s answer: exactly the wire keys, no phone, the reporter\'s own name, the reported party\'s own name', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const blank = await account(BLANK_NAME, '');
      const noPhoneAcc = await account(null, NO_PHONE_NAME);
      const deleted = await account(DELETED_REPORTER, 'مبلّغ محذوف');
      const blankReported = await account(BLANK_REPORTED, '');
      const states: State[] = [
        { label: 'both named', reporterId: reporter.id, reportedId: reported.id, reporterName: 'مبلّغ', reportedName: 'مُبلَّغ عنه' },
        { label: 'a reporter with a blank name', reporterId: blank, reportedId: reported.id, reporterName: '', reportedName: 'مُبلَّغ عنه' },
        { label: 'a reporter with a name and NO phone', reporterId: noPhoneAcc, reportedId: reported.id, reporterName: NO_PHONE_NAME, reportedName: 'مُبلَّغ عنه' },
        { label: 'a guest reporter', reporterId: null, reportedId: reported.id, reporterName: null, reportedName: 'مُبلَّغ عنه' },
        { label: 'a deleted reporter (soft delete keeps the row and its name)', reporterId: deleted, reportedId: reported.id, reporterName: 'مبلّغ محذوف', reportedName: 'مُبلَّغ عنه' },
        { label: 'a report against no account', reporterId: reporter.id, reportedId: null, reporterName: 'مبلّغ', reportedName: null },
        { label: 'a reported party with a blank name', reporterId: reporter.id, reportedId: blankReported, reporterName: 'مبلّغ', reportedName: '' },
      ];
      for (const st of states) {
        // A report against no account is only ever written by the loader (the filing trigger requires the party), so that one is made in ETL mode.
        await owner!.query('BEGIN');
        try {
          if (st.reportedId === null) await owner!.query("SELECT set_config('app.role','etl',true)");
          st.id = (await owner!.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'تدقيق البطاقة') RETURNING id", [st.reporterId, st.reportedId])).rows[0].id as string;
          await owner!.query('COMMIT');
        } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      }
      // A deleted account keeps everything and is only marked (the owner, 17 September): the card still reads its name.
      await owner!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [deleted]);
      const ids = states.map((st) => st.id!);

      const seen = (where: string, st: State, row: Row | undefined): void => {
        assert.ok(row, `${where}: ${st.label}: the card is not there`);
        assert.deepEqual(Object.keys(row).sort(), ROW_KEYS, `${where}: ${st.label}: the key set`);
        assert.deepEqual([row.reporterId, row.reporterName, row.reportedId, row.reportedName], [st.reporterId, st.reporterName, st.reportedId, st.reportedName], `${where}: ${st.label}`);
      };
      // O2, the pending tab.
      const pending = await cardsOf(app, ids, 'pending');
      for (const st of states) seen('O2 pending', st, pending.get(st.id!));
      // O2's one row.
      for (const st of states) {
        const res = await one(app, moderator, st.id!);
        assert.equal(res.statusCode, 200, res.body); noPhone(res.body, `O2 one row, ${st.label}`);
        seen('O2 one row', st, res.json());
      }
      // O3: the verdict's own answer is the same row. Dismissed, so the same reports are then read in the closed tab too.
      for (const st of states) {
        const res = await resolve(app, moderator, st.id!, { status: 'dismissed', note: 'لا شيء' });
        assert.equal(res.statusCode, 200, `${st.label}: ${res.body}`); noPhone(res.body, `O3 resolve, ${st.label}`);
        assert.deepEqual(Object.keys(res.json()), ['report'], `${st.label}: the answer's envelope`);
        seen('O3 resolve', st, res.json().report);
        assert.equal(res.json().report.status, 'dismissed');
      }
      // O2, the closed tab: the same names under the same keys (the card draws the same line in every tab).
      const closed = await cardsOf(app, ids, 'dismissed');
      for (const st of states) seen('O2 dismissed', st, closed.get(st.id!));
    } finally { await app.close(); }
  });

  test('O3\'s undo answers the same row: the restore of a takedown carries both names and no phone', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const { rows: [photo] } = await owner!.query("INSERT INTO contractor_portfolio (account_id, image_url, ordinal, title) VALUES ($1, 'https://files.mokawlon.com/public/images/z.webp', 40, 'عمل ثالث') RETURNING id", [reported.id]);
      const about = (await file(app, reporter.headers, { reportedUserId: reported.id, kind: 'ideaPhoto', reason: 'offensive', contentId: photo.id, contentSummary: 'صورة للتدقيق' })).json().id as string;
      const done = await resolve(app, moderator, about, { status: 'resolved', note: 'أزيلت', takedown: true });
      assert.equal(done.statusCode, 200, done.body);
      noPhone(done.body, 'O3 takedown');
      assert.deepEqual(Object.keys(done.json().report).sort(), ROW_KEYS);
      assert.deepEqual([done.json().report.reporterName, done.json().report.reportedName, done.json().report.tookDown], ['مبلّغ', 'مُبلَّغ عنه', true]);
      const back = await restore(app, moderator, about, { note: 'أعيدت' });
      assert.equal(back.statusCode, 200, back.body);
      noPhone(back.body, 'O3 restore');
      assert.deepEqual(Object.keys(back.json().report).sort(), ROW_KEYS, 'the restore\'s key set');
      assert.deepEqual([back.json().report.reporterName, back.json().report.reportedName, back.json().report.status], ['مبلّغ', 'مُبلَّغ عنه', 'dismissed']);
    } finally { await app.close(); }
  });

  test('core, as the website\'s server code calls it: the page\'s rows carry reporterName and neither phone key', async (t) => {
    if (needDb(t)) return;
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id as string;
    const page = await withActor(pool!, { role: 'moderator', accountId: moderator.id, sessionId: session }, (tx) => reportQueue(tx, { limit: 50, status: 'dismissed' }));
    assert.ok(page.items.length > 0, 'the closed tab is empty: nothing was read');
    for (const it of page.items) {
      assert.deepEqual(Object.keys(it).sort(), ROW_KEYS, 'core\'s row key set');
      assert.equal(typeof it.reporterName === 'string' || it.reporterName === null, true);
      assert.equal((it.reporterName === null), (it.reporterId === null), 'a reporter name exactly where there is a reporter');
    }
  });
});
