// منصة مقاولون — 0533 (offrw, MOD-CANCEL, MC-S2): a moderator's TAKEDOWN of a published project CANCELS it, its offers and its visits, and TELLS the customer and the contractors that a moderator cancelled it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROOF IS IN THE RECEIVER'S INBOX. Every notice below is read from the receiver's own `notifications` (the app role, signed in as that person), after a write made the way production makes it: an ELEVATED MODERATOR on the app role, through
// `request_review` (the review door, the one a client reaches) or `report_resolve` (the report door, API-only), each in a transaction of its own that COMMITS before anybody's inbox is read (`requests_chats_follow` is a DEFERRED constraint trigger: a chat notice
// is written at COMMIT, so a read before it, or a rolled-back transaction, finds none and a «told once» goes green for the wrong reason: trap T-11). Never ETL mode for the thing under test: in ETL mode every notice is skipped by design. The planting of a state
// (a visit, a hire, a saved project) is the loader's mode, and is only ever the fixture.
// The migration is found by its NAME SUFFIX, never by its number: the number is decided at landing. The words are written here from the plan's section A, apart from the migration (the owner approved them word for word, 30 Nov 2026).
//
//   RV  the REVIEW DOOR first (the one a client reaches): case 8 and its receivers, the empty note refused (§17.1), case 9 (a project never published: unchanged), case 10 (a legacy row, published and pending), case 14 (the moderator's own project), the put-back.
//   RP  the REPORT DOOR (API-only): cases 1 and 2, 3 (a hire), 4, 5 and 6 (hidden only), 7, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21.
//   M   the three restated bodies are the last migration's text with ONLY the planned lines changed; the cancel definer's facts and grants.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myOffers } from '../../core/src/application-read.ts';
import { myQuote } from '../../core/src/application-write.ts';
import { threadMilestones } from '../../core/src/milestones.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const SUFFIX = '_a_moderators_takedown_cancels_the_project_its_offers_and_its_visits_and_tells_both_sides.sql';
const FILE = FILES.find((f) => f.endsWith(SUFFIX));

const TAG = `p534-${process.pid}-`;
let db, app, n = 0;
const modSession = new Map();

// ---- THE WORDS (plan section A, approved by the owner): written down here, never read from the migration ------------------------------------------------------
const LABEL = 'ترميم فيلا';
const W1_TITLE = 'تم إلغاء مشروعك بقرار من المشرف';
const W23_TITLE = 'تم إلغاء المشروع';
const W2 = 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك.';
const W2_VISIT = 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك وأُلغيت المعاينة.';
const W3 = 'تم إلغاء المشروع الذي دُعيت إليه بقرار من المشرف.';
const RESEND = '. يمكنك تعديله وإعادة إرساله';
const W1_VISITS = `تم إلغاء مشروع "${LABEL}" بقرار من المشرف، وأُلغيت المعاينات${RESEND}`;           // a report's takedown, a visit ended, nobody hired
const W1_PLAIN = `تم إلغاء مشروع "${LABEL}" بقرار من المشرف${RESEND}`;
const W1_HIRED = `تم إلغاء مشروع "${LABEL}" بقرار من المشرف`;                                       // a hired project: nothing to resend
const NOTE = 'الصور غير واضحة';
const HIDDEN_TITLE = 'تم إخفاء محتوى لك بعد مراجعة بلاغ';                                              // the hide-only branches keep today's words
const HIDDEN_BODY = 'أُخفي طلبك بعد مراجعة بلاغ عليه.';
const GONE = { title: 'لم يعد الطلب متاحًا', body: 'لم يعد الطلب الذي قدّمت عليه متاحًا.' };
const GONE_VISIT = { title: 'لم يعد الطلب متاحًا', body: 'لم يعد الطلب الذي قدّمت عليه متاحًا وأُلغيت المعاينة.' };
const SAVER = { title: 'مشروع محفوظ لم يعد متاحًا', body: `المشروع "${LABEL}" الذي حفظته لم يعد معروضًا.` };
const CHAT_CLOSED = (chat) => ({ type: 'system', title: 'تم إغلاق المشروع', body: `المشروع «${LABEL}» الذي تواصلت بشأنه لم يعد متاحًا، وأُغلقت المحادثة بشأنه.`, target_type: 'chat', target_id: chat, opens: null, actor_id: null, by_system: true, application_id: null });
/** The shape of one of the three notices: by the system, no actor, no application, type `moderation` (always shown). */
const NOTICE = (title, body, opens) => ({ type: 'moderation', title, body, target_type: null, target_id: null, opens, actor_id: null, by_system: true, application_id: null });

// ---- connections ---------------------------------------------------------------------------------------------------------------------------------
const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
/** The loader's mode: nothing tells anybody. For PLANTING a state, never for the thing under test. */
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one. Returns the rows. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id','',true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** An ELEVATED moderator on the app role: the way the API reaches a moderator's door. The transaction COMMITS before this returns. */
const asMod = async (mod, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [mod, modSession.get(mod) ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** Core's own reads, in one transaction of `who` as the app role. */
const viaCore = async (who, work) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code ?? null, constraint: e.constraint ?? null }; } };

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM reports WHERE reporter_id IN (${mine}) OR reported_id IN (${mine})`,
      `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

// ---- fixtures: every state PLANTED, as the loader writes a row ------------------------------------------------------------------------------------
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour. */
const moderator = async (name) => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};
/** A project of `customer`. `o.status` and `o.published` (default: published when it is shown), `o.cancelled` (the customer's own cancel), `o.details`. */
const project = async (customer, o = {}) => {
  const status = o.status ?? 'open';
  const published = o.published ?? ['open', 'closed', 'inProgress', 'completed'].includes(status);
  return (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at, cancelled_at)
     VALUES ($1, $2, $3, $4::request_status, ${published ? "now() - interval '2 days'" : 'NULL'}, CASE WHEN $4 = 'pending' THEN NULL ELSE now() - interval '2 days' END,
             ${status === 'completed' ? "now() - interval '1 day'" : 'NULL'}, ${o.cancelled ? "now() - interval '1 day'" : 'NULL'}) RETURNING id`,
    [customer, `${TAG}${++n}`, o.details ?? LABEL, status])).rows[0].id;
};
/** An offer as the loader writes it. `o.status`, `o.visit` ('proposed' | 'confirmed'), and the other states' marks: `o.lost`, `o.block`, `o.withdrawn`. */
const offer = async (req, contractor, o = {}) => {
  const status = o.status ?? 'pending';
  return (await inEtl(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, status, decided_at, withdrawn_at, lost_to_hire_at, closed_by_block_at, visit_status, visit_at)
     VALUES ($1, $2, 'عرض', 250000, 250000, $3::application_status, CASE WHEN $3 IN ('approved', 'rejected') THEN now() - interval '1 day' END,
             CASE WHEN $3 = 'withdrawn' THEN now() - interval '1 day' END, ${o.lost ? "now() - interval '1 day'" : 'NULL'}, ${o.block ? "now() - interval '1 day'" : 'NULL'},
             ${o.visit ? `'${o.visit}'::visit_status` : "'none'::visit_status"}, ${o.visit ? "now() + interval '1 day'" : 'NULL'}) RETURNING id`,
    [req, contractor, status])).rows[0].id;
};
/** A hire, planted: a live engagement on the approved offer, and the project in progress. */
const hire = async (req, customer, contractor, application) => {
  await inEtl(`UPDATE requests SET status = 'inProgress' WHERE id = $1`, [req]);
  await inEtl(`INSERT INTO engagements (request_id, application_id, customer_id, contractor_id, hired_at, agreed_price) VALUES ($1, $2, $3, $4, now() - interval '3 days', 250000)`,
    [req, application, customer, contractor]);
};
const invite = (req, contractor) => inEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [req, contractor]);
const save = (req, account) => inEtl('INSERT INTO saved_requests (account_id, request_id) VALUES ($1, $2)', [account, req]);
/** The chat the contractor's contact filed, as the project's chat: the label is the project's text (0439). */
const chat = async (req, customer, other) => {
  const [lo, hi] = [customer, other].sort();
  return (await inEtl(`INSERT INTO conversations (party_low, party_high, project_summary, advert_kind, advert_id) VALUES ($1, $2, $3, 'request', $4) RETURNING id`, [lo, hi, LABEL, req])).rows[0].id;
};
/** A report on the project (filed as its reporter, through the door), and the takedown on it (as an elevated moderator). */
const report = async (reporter, customer, req) => {
  const id = randomUUID();
  await asApp(reporter, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary) VALUES ($1, app_account_id(), $2, 'askedService', 'offensive', $3, 'محتوى مسيء')`, [id, customer, req]);
  return id;
};
const takeDown = (mod, rid) => asMod(mod, "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rid]);
const refuse = (mod, req, note) => asMod(mod, "SELECT request_review($1, 'rejected'::request_status, $2)", [req, note]);

const inbox = async (who) => asApp(who, `SELECT type::text AS type, title, body, target_type::text AS target_type, target_id, opens::text AS opens, actor_id, by_system, application_id
                                          FROM notifications ORDER BY created_at, id`);
const shape = (rows) => rows.map(({ type, title, body, target_type, target_id, opens, actor_id, by_system, application_id }) => ({ type, title, body, target_type, target_id, opens, actor_id, by_system, application_id }));
const row = async (req) => (await db.query(
  `SELECT status::text AS status, cancelled_at, cancelled_by_moderator_at AS mark, deleted_at, review_note, reviewed_by, reviewed_at FROM requests WHERE id = $1`, [req])).rows[0];
const offers = async (req) => Object.fromEntries((await db.query(
  `SELECT contractor_id, status::text AS status, cancelled_by_moderator_at AS mark, decided_at, visit_status::text AS visit, visit_at FROM applications WHERE request_id = $1`, [req])).rows.map((r) => [r.contractor_id, r]));
const engagement = async (req) => (await db.query('SELECT cancelled_at, cancelled_by, cancel_reason FROM engagements WHERE request_id = $1', [req])).rows[0];
/** The project's stamps as text (microseconds). */
const stampsText = async (req) => (await db.query(`SELECT deleted_at::text AS deleted, cancelled_at::text AS cancelled, cancelled_by_moderator_at::text AS mark FROM requests WHERE id = $1`, [req])).rows[0];
const total = async (ids) => Number((await db.query('SELECT count(*) AS c FROM notifications WHERE account_id = ANY ($1)', [ids])).rows[0].c);

let modA, modB, reporter, cityId, regionId, tradeId;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  modA = await moderator('مشرف أ'); modB = await moderator('مشرف ب');
  reporter = await mk('مبلّغ');
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
  tradeId = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

/** The usual cast of an OPEN project: its customer; two waiting offers (q1 with a CONFIRMED visit, q2 with a PROPOSED one), a third with none (q3), an invitee who never quoted (iv), a saver (sv), a chat partner who sent no offer (cp), and q1 who chatted too. */
async function openScene(o = {}) {
  const s = { cu: await mk('عميل'), q1: await mk('مقاول أ', { contractor: true }), q2: await mk('مقاول ب', { contractor: true }), q3: await mk('مقاول ج', { contractor: true }),
    iv: await mk('مدعو', { contractor: true }), sv: await mk('حافظ'), cp: await mk('مراسل', { contractor: true }) };
  s.req = await project(s.cu, o.project ?? {});
  s.a1 = await offer(s.req, s.q1, { visit: 'confirmed' }); s.a2 = await offer(s.req, s.q2, { visit: 'proposed' }); s.a3 = await offer(s.req, s.q3);
  await invite(s.req, s.iv); await save(s.req, s.sv);
  s.chat1 = await chat(s.req, s.cu, s.q1); s.chatP = await chat(s.req, s.cu, s.cp);
  s.everyone = [s.cu, s.q1, s.q2, s.q3, s.iv, s.sv, s.cp];
  return s;
}

describe('RV: the REVIEW DOOR (case 8, the one a client reaches), written first', () => {
  let s, before_, out;
  before(async () => {
    s = await openScene();
    before_ = { moderator: await total([modA]) };
    out = await refuse(modA, s.req, NOTE);                                         // COMMITS: the chat notice is written at COMMIT (T-11)
  });

  test('RV-1 the project is CANCELLED: closed + cancelled_at + the mark + hidden, all ONE now(), with the review fields the door writes', async () => {
    const r = await row(s.req);
    assert.equal(r.status, 'closed');
    for (const k of ['cancelled_at', 'mark', 'deleted_at']) assert.notEqual(r[k], null, k);
    assert.equal(r.cancelled_at.getTime(), r.mark.getTime(), 'cancelled_at is the mark');
    assert.equal(r.deleted_at.getTime(), r.mark.getTime(), 'deleted_at is the mark');
    assert.deepEqual([r.review_note, r.reviewed_by], [NOTE, modA]);
    assert.notEqual(r.reviewed_at, null);
    assert.equal(out[0].request_review, 0, 'the door answers 0 announced');
  });

  test('RV-2 the offers: both waiting ones rejected + the mark (decided_at the project\'s clock), their visits ended with the moment kept; nothing hired, no engagement', async () => {
    const r = await row(s.req), o = await offers(s.req);
    for (const q of [s.q1, s.q2, s.q3]) {
      assert.deepEqual([o[q].status, o[q].mark?.getTime(), o[q].decided_at?.getTime()], ['rejected', r.mark.getTime(), r.mark.getTime()], `offer ${q}`);
    }
    assert.deepEqual([o[s.q1].visit, o[s.q2].visit, o[s.q3].visit], ['none', 'none', 'none']);
    assert.notEqual(o[s.q1].visit_at, null, 'the visit moment is kept');
    assert.equal(await engagement(s.req), undefined);
  });

  test('RV-3 THE CUSTOMER is told ONCE, in W1 (title and body by value, the moderator\'s note, the visit part plural, the resend sentence), by the system, opening «طلباتي», no application', async () => {
    assert.deepEqual(shape(await inbox(s.cu)), [NOTICE(W1_TITLE, `تم إلغاء مشروع "${LABEL}" بقرار من المشرف، وأُلغيت المعاينات: ${NOTE}${RESEND}`, 'myRequests')]);
  });

  test('RV-4 each contractor is told ONCE, in W2: the visit clause only for the offer whose visit ended; the one who also CHATTED is not told a second time by the chat (told once); opens «عروضي»', async () => {
    assert.deepEqual(shape(await inbox(s.q1)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')], 'q1 held a confirmed visit and chatted');
    assert.deepEqual(shape(await inbox(s.q2)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')], 'q2 held a proposed visit');
    assert.deepEqual(shape(await inbox(s.q3)), [NOTICE(W23_TITLE, W2, 'myOffers')], 'q3 held no visit');
  });

  test('RV-5 an INVITEE who never quoted is told once, in W3, and it opens nothing', async () => {
    assert.deepEqual(shape(await inbox(s.iv)), [NOTICE(W23_TITLE, W3, null)]);
  });

  test('RV-6 a CHAT PARTNER with no offer is told by the chat-close notice, which NAMES the project (the positive pin: the label is not blanked)', async () => {
    assert.deepEqual(shape(await inbox(s.cp)), [CHAT_CLOSED(s.chatP)]);
    assert.equal((await db.query('SELECT project_summary FROM conversations WHERE id = $1', [s.chatP])).rows[0].project_summary, LABEL, 'no conversation row is touched by the cancel except its close');
  });

  test('RV-7 a SAVER is told by the saver\'s notice only, once; and THE MODERATOR is told nothing at all', async () => {
    const got = await inbox(s.sv);
    assert.deepEqual(got.map((x) => [x.title, x.body]), [[SAVER.title, SAVER.body]]);
    assert.equal(await total([modA]), before_.moderator, 'the moderator was told something');
  });

  test('RV-8 the offer-holder who also chatted: his chat is closed read-only by the chat trigger and he has exactly the one notice (told once)', async () => {
    assert.equal((await db.query('SELECT closed_as FROM conversations WHERE id = $1', [s.chat1])).rows[0].closed_as, 'readOnly');
    assert.equal((await inbox(s.q1)).length, 1);
  });
});

describe('RV (cont.): the empty note, the refusals that are NOT a cancel, the legacy rows, the moderator\'s own project', () => {
  test('RV-9 (§17.1) a cancel with an empty, missing or blank note is REFUSED with `note_required` and NOTHING is written: the project, its offers, its visits and every inbox are as they were; the same call with a note cancels (the control)', async () => {
    const s = await openScene();
    const was = await row(s.req), wasOffers = await offers(s.req), wasTotal = await total(s.everyone);
    // the HOUSE trim (app_trim: every Unicode white space), not btrim's spaces alone (the review, LOW-1): a tab, a new line and a no-break space say nothing either
    for (const note of ['', '   ', null, '\t\t\t', '\n\n\n', '\u00a0\u00a0\u00a0', ' \t\n\u00a0 \u2003 ']) {
      const r = await refusal(() => refuse(modA, s.req, note));
      assert.deepEqual([JSON.stringify(note), r], [JSON.stringify(note), { code: '22023', constraint: 'note_required' }]);
    }
    assert.deepEqual(await row(s.req), was, 'the project was written');
    assert.deepEqual(await offers(s.req), wasOffers, 'an offer was written');
    assert.equal(await total(s.everyone), wasTotal, 'somebody was told');
    assert.equal((await db.query('SELECT count(*) AS c FROM engagements WHERE request_id = $1', [s.req])).rows[0].c, '0');
    // CONTROL: the note was the only thing missing.
    await refuse(modA, s.req, NOTE);
    assert.equal((await row(s.req)).status, 'closed');
  });

  test('RV-10 (case 9) a project NEVER published, refused for the first time, is NOT cancelled: `rejected` as before, no mark, not hidden, the customer told in today\'s words (with the note, and without one), no contractor told, an empty note allowed', async () => {
    const cu = await mk('عميل'), q1 = await mk('مقاول', { contractor: true });
    const withNote = await project(cu, { status: 'pending', published: false }), without = await project(cu, { status: 'pending', published: false, details: 'تركيب مكيفات' });
    await offer(withNote, q1);                                                         // planted: a never-published project has no offer in life; the point is that nothing is told
    await refuse(modA, withNote, NOTE); await refuse(modA, without, '');
    for (const req of [withNote, without]) {
      const r = await row(req);
      assert.deepEqual([r.status, r.mark, r.deleted_at, r.cancelled_at], ['rejected', null, null, null]);
    }
    assert.equal((await offers(withNote))[q1].status, 'pending');
    const got = shape(await inbox(cu));
    assert.deepEqual(got.map((x) => [x.type, x.title, x.body, x.opens, x.actor_id, x.by_system]),
      [['moderation', 'لم يتم نشر مشروعك', `مشروعك "${LABEL}": ${NOTE}`, null, modA, true],
       ['moderation', 'لم يتم نشر مشروعك', 'مشروعك "تركيب مكيفات" لم يُقبل. يمكنك تعديله وإعادة إرساله', null, modA, true]]);
    assert.equal((await inbox(q1)).length, 0, 'a contractor was told of a project that was never his');
  });

  test('RV-11 (case 10, a SERVER test on a PLANTED LEGACY row: published_at set, status pending, offers waiting) is cancelled like case 8: the takedown is decided by `published_at`, not by the status (MC-30)', async () => {
    const s = await openScene({ project: { status: 'pending', published: true } });
    await refuse(modA, s.req, NOTE);
    const r = await row(s.req);
    assert.deepEqual([r.status, r.mark?.getTime() === r.cancelled_at?.getTime(), r.mark?.getTime() === r.deleted_at?.getTime()], ['closed', true, true]);
    assert.deepEqual((await offers(s.req))[s.q1].status, 'rejected');
    assert.deepEqual(shape(await inbox(s.cu)), [NOTICE(W1_TITLE, `تم إلغاء مشروع "${LABEL}" بقرار من المشرف، وأُلغيت المعاينات: ${NOTE}${RESEND}`, 'myRequests')]);
    assert.deepEqual(shape(await inbox(s.q1)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')]);
    assert.deepEqual(shape(await inbox(s.iv)), [NOTICE(W23_TITLE, W3, null)]);
    // no saver is told: a project waiting for review was never on the board (the saver trigger tells only a project that was shown)
    assert.equal((await inbox(s.sv)).length, 0);
  });

  test('RV-12 (case 14) the customer is the MODERATOR (0420): W1 is written to her too, with no actor; the moderator is excluded from the CONTRACTORS\' set only (a moderator\'s own offer is closed and marked but not told, nor an invitation of his)', async () => {
    const s = await openScene();
    const mp = await project(modA, {}), q = await mk('مقاول', { contractor: true });
    await offer(mp, q);
    await refuse(modA, mp, NOTE);                                                      // she refuses her own project
    assert.deepEqual(shape(await inbox(modA)), [NOTICE(W1_TITLE, `تم إلغاء مشروع "${LABEL}" بقرار من المشرف: ${NOTE}${RESEND}`, 'myRequests')]);
    assert.deepEqual(shape(await inbox(q)), [NOTICE(W23_TITLE, W2, 'myOffers')]);
    // a moderator who holds an offer on, and an invitation to, another customer's project is not told as a contractor (and his offer is still closed)
    await inEtl('INSERT INTO applications (request_id, contractor_id, message, price, filed_price) VALUES ($1, $2, \'عرض\', 1, 1)', [s.req, modB]);
    await inEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [s.req, modB]);
    const wasB = await total([modB]);
    await refuse(modB, s.req, NOTE);
    assert.equal(await total([modB]), wasB, 'the moderator was told as a contractor');
    assert.equal((await offers(s.req))[modB].status, 'rejected');
  });

  test('RV-13 the legacy PUT-BACK is unchanged: a refused project that was published, sent back to open, tells its waiting offers «عاد الطلب متاحًا» (opens the project), the customer «تم نشر مشروعك»; nothing is cancelled, no announcement', async () => {
    const cu = await mk('عميل'), q1 = await mk('مقاول', { contractor: true });
    const req = await project(cu, { status: 'rejected', published: true });
    await offer(req, q1);
    const out = await asMod(modA, "SELECT request_review($1, 'open'::request_status, NULL)", [req]);
    assert.equal(out[0].request_review, 0);
    assert.deepEqual([(await row(req)).status, (await row(req)).mark], ['open', null]);
    assert.deepEqual(shape(await inbox(q1)), [{ type: 'moderation', title: 'عاد الطلب متاحًا', body: 'عاد الطلب الذي قدّمت عليه متاحًا.', target_type: 'request', target_id: req, opens: null, actor_id: null, by_system: true, application_id: null }]);
    assert.deepEqual((await inbox(cu)).map((x) => x.title), ['تم نشر مشروعك']);
  });

  test('RV-14 a PUBLISHED project already REFUSED (rejected: a legacy row) refused again with a changed note is NOT a cancel (it is not open or pending): the customer is told the new note, as before', async () => {
    const cu = await mk('عميل');
    const req = await project(cu, { status: 'rejected', published: true });
    await refuse(modA, req, NOTE);
    const r = await row(req);
    assert.deepEqual([r.status, r.mark, r.deleted_at], ['rejected', null, null]);
    assert.deepEqual((await inbox(cu)).map((x) => [x.title, x.body]), [['لم يتم نشر مشروعك', `مشروعك "${LABEL}": ${NOTE}`]]);
  });
});

// ======================================================================================================================================================
// RP: THE REPORT DOOR. API-only (no client sends a takedown on a report): tested as an elevated moderator through `report_resolve`, the way the API reaches it.
describe('RP: the report\'s takedown of an OPEN project (cases 1, 2, 15)', () => {
  let s, rid, wasModerator;
  before(async () => {
    s = await openScene();
    rid = await report(reporter, s.cu, s.req);
    wasModerator = await total([modA]);
    await takeDown(modA, rid);                                                         // COMMITS (T-11)
  });

  test('RP-1 (case 1) the project is CANCELLED exactly as the review door cancels it, from ONE now(), and it is the stamp the report itself recorded (`took_down_at`), so the owner\'s list keeps the row read-only', async () => {
    const r = await row(s.req), o = await offers(s.req);
    assert.equal(r.status, 'closed');
    assert.deepEqual([r.cancelled_at.getTime() === r.mark.getTime(), r.deleted_at.getTime() === r.mark.getTime()], [true, true]);
    for (const q of [s.q1, s.q2, s.q3]) assert.deepEqual([o[q].status, o[q].mark?.getTime(), o[q].decided_at?.getTime(), o[q].visit], ['rejected', r.mark.getTime(), r.mark.getTime(), 'none'], `offer ${q}`);
    assert.notEqual(o[s.q1].visit_at, null, 'the moment is kept');
    const rep = (await db.query('SELECT took_down, took_down_at, status::text AS status FROM reports WHERE id = $1', [rid])).rows[0];
    assert.deepEqual([rep.took_down, rep.status, rep.took_down_at.getTime()], [true, 'resolved', r.deleted_at.getTime()]);
    // (read in SQL: a JS Date holds milliseconds and the stamp holds microseconds)
    assert.equal((await asApp(s.cu, "SELECT my_content_taken_down('askedService', q.id, q.deleted_at) AS t FROM requests q WHERE q.id = $1", [s.req]))[0].t, true, 'the customer\'s own row is a takedown that stands');
  });

  test('RP-2 the CUSTOMER gets W1 ONLY (no report-hidden notice beside it): no note, the visit part plural, the resend sentence, opening «طلباتي»', async () => {
    assert.deepEqual(shape(await inbox(s.cu)), [NOTICE(W1_TITLE, W1_VISITS, 'myRequests')]);
  });

  test('RP-3 each contractor: W2 once, the visit clause only for the offer whose visit ended; the invitee W3 once; the chat partner the chat notice once; the saver the saver notice once; the moderator nothing', async () => {
    assert.deepEqual(shape(await inbox(s.q1)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')]);
    assert.deepEqual(shape(await inbox(s.q2)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')]);
    assert.deepEqual(shape(await inbox(s.q3)), [NOTICE(W23_TITLE, W2, 'myOffers')]);
    assert.deepEqual(shape(await inbox(s.iv)), [NOTICE(W23_TITLE, W3, null)]);
    assert.deepEqual(shape(await inbox(s.cp)), [CHAT_CLOSED(s.chatP)]);
    assert.deepEqual((await inbox(s.sv)).map((x) => [x.title, x.body]), [[SAVER.title, SAVER.body]], 'the saver is told by the saver\'s notice, once');
    assert.equal(await total([modA]), wasModerator);
  });
});

describe('RP (cont.): a PROPOSED visit alone (case 2), a hire (case 3), a project the customer closed (case 4)', () => {
  test('RP-4 (case 2) a project whose only visit is PROPOSED: the same, W1 says the visits', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu); await offer(req, q, { visit: 'proposed' });
    await takeDown(modA, await report(reporter, cu, req));
    assert.deepEqual(shape(await inbox(cu)), [NOTICE(W1_TITLE, W1_VISITS, 'myRequests')]);
    assert.deepEqual(shape(await inbox(q)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')]);
  });

  test('RP-5 (case 3) a HIRED project: the engagement is cancelled with the PROJECT\'S stamp by the moderator; the hired offer stays `approved` + the mark (its decision kept); W2 to him once; the pending rival is closed; the pair\'s chat is `agreed` and tells nobody; W1 has no resend sentence', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول مُوظَّف', { contractor: true }), rival = await mk('منافس', { contractor: true });
    const req = await project(cu); const ah = await offer(req, h, { status: 'approved', visit: 'confirmed' }); await offer(req, rival);
    await hire(req, cu, h, ah);
    const pair = await chat(req, cu, h);
    const decided = (await db.query('SELECT decided_at FROM applications WHERE id = $1', [ah])).rows[0].decided_at;
    await takeDown(modA, await report(reporter, cu, req));
    const r = await row(req), o = await offers(req), e = await engagement(req);
    assert.equal(e.cancelled_at.getTime(), r.cancelled_at.getTime(), 'the engagement\'s stamp is the project\'s');
    assert.deepEqual([e.cancelled_by, e.cancel_reason], [modA, 'a moderator took the project down']);
    assert.deepEqual([o[h].status, o[h].mark.getTime(), o[h].decided_at.getTime(), o[h].visit], ['approved', r.mark.getTime(), decided.getTime(), 'none']);
    assert.deepEqual([o[rival].status, o[rival].mark.getTime()], ['rejected', r.mark.getTime()]);
    assert.deepEqual(shape(await inbox(h)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')], 'the hired contractor: W2 once, and the chat tells nobody');
    assert.equal((await db.query('SELECT closed_as FROM conversations WHERE id = $1', [pair])).rows[0].closed_as, 'agreed', 'the pair\'s chat is `agreed` only while the engagement\'s stamp is the project\'s');
    assert.deepEqual(shape(await inbox(cu)), [NOTICE(W1_TITLE, `تم إلغاء مشروع "${LABEL}" بقرار من المشرف، وأُلغيت المعاينات`, 'myRequests')]);
    // B-1 (b): BOTH sides may still rate: the chat's milestones page reads for the hidden project and says so to each
    for (const who of [cu, h]) assert.equal((await viaCore(who, (tx) => threadMilestones(tx, pair)))?.canReview, true, 'canReview');
  });

  test('RP-6 (case 3, no visit) a hired project with nothing else: the customer\'s W1 is the plan\'s third example, word for word; the engagement is the one the cancel closed', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true });
    const req = await project(cu); const ah = await offer(req, h, { status: 'approved' });
    await hire(req, cu, h, ah);
    await takeDown(modA, await report(reporter, cu, req));
    assert.deepEqual(shape(await inbox(cu)), [NOTICE(W1_TITLE, 'تم إلغاء مشروع "ترميم فيلا" بقرار من المشرف', 'myRequests')]);
    assert.deepEqual(shape(await inbox(h)), [NOTICE(W23_TITLE, 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك.', 'myOffers')]);
  });

  test('RP-7 (case 4) a project the CUSTOMER closed (status closed, never cancelled) with waiting offers is cancelled as case 1: it was published, it is not cancelled yet', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu, { status: 'closed' }); await offer(req, q);
    await takeDown(modA, await report(reporter, cu, req));
    const r = await row(req);
    assert.deepEqual([r.status, r.mark?.getTime() === r.cancelled_at?.getTime()], ['closed', true]);
    assert.equal((await offers(req))[q].status, 'rejected');
    assert.deepEqual(shape(await inbox(cu)), [NOTICE(W1_TITLE, W1_PLAIN, 'myRequests')]);
    assert.deepEqual(shape(await inbox(q)), [NOTICE(W23_TITLE, W2, 'myOffers')]);
  });
});

describe('RP (cont.): the two projects that are only HIDDEN (cases 5, 6, 7), and the offers that are not the cancel\'s (case 11)', () => {
  const chipOf = async (who, application) => (await viaCore(who, (tx) => myOffers(tx, {}))).items.find((i) => i.id === application)?.chip;

  test('RP-8 (case 5) a COMPLETED project is only HIDDEN: no mark, its hired offer UNMARKED (chip `done` while visible, `closed` once hidden), a live visit ended with the sentence the owner approved, the customer in today\'s words', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true }), w = await mk('مقاول ب', { contractor: true });
    const req = await project(cu, { status: 'completed' }); const ah = await offer(req, h, { status: 'approved', visit: 'confirmed' }); await offer(req, w);
    await inEtl(`INSERT INTO engagements (request_id, application_id, customer_id, contractor_id, hired_at, completed_at, agreed_price) VALUES ($1, $2, $3, $4, now() - interval '5 days', now() - interval '1 day', 1)`, [req, ah, cu, h]);
    assert.equal(await chipOf(h, ah), 'done', 'CONTROL: the chip before the takedown');
    await takeDown(modA, await report(reporter, cu, req));
    const r = await row(req), o = await offers(req);
    assert.deepEqual([r.status, r.mark, r.cancelled_at, r.deleted_at !== null], ['completed', null, null, true]);
    assert.deepEqual([o[h].status, o[h].mark, o[h].visit, o[w].status, o[w].mark], ['approved', null, 'none', 'pending', null], 'a completed project\'s offers are untouched, unmarked');
    assert.equal((await engagement(req)).cancelled_at, null);
    assert.equal(await chipOf(h, ah), 'closed', 'a hidden project\'s hired offer reads `closed` (the project is out of sight): never `done`, never `cancelled`');
    assert.deepEqual(shape(await inbox(cu)), [{ ...NOTICE(HIDDEN_TITLE, HIDDEN_BODY, 'myRequests') }]);
    assert.deepEqual(shape(await inbox(h)), [NOTICE(GONE_VISIT.title, GONE_VISIT.body, 'myOffers')], 'the visit that ended is in his sentence');
    assert.deepEqual(shape(await inbox(w)), [NOTICE(GONE.title, GONE.body, 'myOffers')], 'no visit: today\'s words');
  });

  test('RP-9 (case 6) a project the customer already CANCELLED is only HIDDEN: no mark, her `cancelled_at` untouched, the hired offer unmarked (chip `cancelled` while visible, `closed` once hidden), a live visit ended', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true });
    const req = await project(cu, { status: 'closed', cancelled: true }); const ah = await offer(req, h, { status: 'approved', visit: 'confirmed' });
    await inEtl(`INSERT INTO engagements (request_id, application_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, agreed_price) VALUES ($1, $2, $3, $4, now() - interval '5 days', now() - interval '1 day', $3, 1)`, [req, ah, cu, h]);
    const was = await row(req);
    assert.equal(await chipOf(h, ah), 'cancelled', 'CONTROL: the chip before the takedown');
    await takeDown(modA, await report(reporter, cu, req));
    const r = await row(req), o = await offers(req);
    assert.deepEqual([r.status, r.mark, r.cancelled_at.getTime(), r.deleted_at !== null], ['closed', null, was.cancelled_at.getTime(), true]);
    assert.deepEqual([o[h].status, o[h].mark, o[h].visit], ['approved', null, 'none']);
    assert.equal(await chipOf(h, ah), 'closed');
    assert.deepEqual(shape(await inbox(cu)), [NOTICE(HIDDEN_TITLE, HIDDEN_BODY, 'myRequests')]);
    assert.deepEqual(shape(await inbox(h)), [NOTICE(GONE_VISIT.title, GONE_VISIT.body, 'myOffers')]);
  });

  test('RP-37 (review LOW-5, FX-8) a project the CUSTOMER cancelled, then HIDDEN by a report, is PUT BACK by another moderator: the restore SUCCEEDS (`restore_cancelled` reads the moderator\'s MARK, never her own `cancelled_at`): `deleted_at` cleared, her `cancelled_at` and her engagement untouched, no mark, the hired offer as it was, and her notice «أُعيد محتواك بعد المراجعة» is in HER inbox after COMMIT', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true });
    const req = await project(cu, { status: 'closed', cancelled: true }); const ah = await offer(req, h, { status: 'approved', visit: 'confirmed' });
    await inEtl(`INSERT INTO engagements (request_id, application_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, agreed_price) VALUES ($1, $2, $3, $4, now() - interval '5 days', now() - interval '1 day', $3, 1)`, [req, ah, cu, h]);
    const rid = await report(reporter, cu, req);
    await takeDown(modA, rid);
    const hidden = await stampsText(req);
    assert.deepEqual([hidden.mark, hidden.cancelled !== null, hidden.deleted !== null], [null, true, true], 'the fixture: hidden, her own cancel, no mark (RP-9)');
    const eng = await engagement(req), wasInbox = { cu: (await inbox(cu)).length };
    const r = await refusal(() => asMod(modB, 'SELECT report_restore($1)', [rid]));
    assert.equal(r, null, `the put-back of her own cancelled project was refused: ${JSON.stringify(r)} (the refusal reads the moderator's mark, not cancelled_at)`);
    const now = await stampsText(req), o = await offers(req), after = await row(req);
    assert.deepEqual([after.status, now.deleted, now.mark], ['closed', null, null], 'the project did not come back as her own cancelled one');
    assert.equal(now.cancelled, hidden.cancelled, 'her own `cancelled_at` was touched');
    assert.deepEqual([o[h].status, o[h].mark], ['approved', null], 'the hired offer was touched');
    assert.deepEqual(await engagement(req), eng, 'her engagement was touched');
    assert.equal((await db.query('SELECT status::text AS status FROM reports WHERE id = $1', [rid])).rows[0].status, 'dismissed', 'the report was not dismissed by the restore');
    const mine = shape(await inbox(cu));
    assert.equal(mine.length, wasInbox.cu + 1, 'exactly one notice to the customer at the restore');
    assert.deepEqual(mine[mine.length - 1], { type: 'moderation', title: 'أُعيد محتواك بعد المراجعة', body: 'أُعيد طلبك بعد المراجعة.', target_type: 'request', target_id: req, opens: null, actor_id: null, by_system: true, application_id: null }, 'her put-back notice, read in her own inbox');
  });

  test('RP-29 (the lead\'s decision (c), 3 Dec, review LOW-4) a hide-only takedown that ENDS a contractor\'s live visit TELLS him, even when the project is not on the board (a suspended customer; a legacy refused published project), with the owner\'s sentence of 30 Nov, word for word; a contractor whose visit did not end is told only when the project IS on the board (today\'s set)', async () => {
    // a completed project of a SUSPENDED customer: the hired contractor holds a confirmed visit, a second one a waiting offer with none
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true }), w = await mk('مقاول ب', { contractor: true });
    const req = await project(cu, { status: 'completed' }); await offer(req, h, { status: 'approved', visit: 'confirmed' }); await offer(req, w);
    await inEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [req]);
    await takeDown(modA, await report(reporter, cu, req));
    assert.deepEqual([(await offers(req))[h].visit, (await offers(req))[h].mark], ['none', null]);
    assert.deepEqual(shape(await inbox(h)), [NOTICE(GONE_VISIT.title, GONE_VISIT.body, 'myOffers')], 'the contractor whose visit ended was not told, or not in the owner\'s sentence');
    assert.equal(await total([w]), 0, 'a contractor whose visit did not end was told of a project that was not on the board');
    // a LEGACY refused project that was published (rejected, published_at set): not on the board either; the same
    const cu2 = await mk('عميل'), h2 = await mk('مقاول', { contractor: true }), w2 = await mk('مقاول ب', { contractor: true });
    const old = await project(cu2, { status: 'rejected', published: true }); await offer(old, h2, { visit: 'proposed' }); await offer(old, w2);
    await takeDown(modA, await report(reporter, cu2, old));
    assert.deepEqual((await offers(old))[h2].visit, 'none');
    assert.deepEqual(shape(await inbox(h2)), [NOTICE(GONE_VISIT.title, GONE_VISIT.body, 'myOffers')]);
    assert.equal(await total([w2]), 0);
    // CONTROL: the same completed project with its customer VISIBLE tells both, each in his own sentence (the visit sentence only for the one whose visit ended)
    const cu3 = await mk('عميل'), h3 = await mk('مقاول', { contractor: true }), w3 = await mk('مقاول ب', { contractor: true });
    const on = await project(cu3, { status: 'completed' }); await offer(on, h3, { status: 'approved', visit: 'confirmed' }); await offer(on, w3);
    await takeDown(modA, await report(reporter, cu3, on));
    assert.deepEqual(shape(await inbox(h3)), [NOTICE(GONE_VISIT.title, GONE_VISIT.body, 'myOffers')]);
    assert.deepEqual(shape(await inbox(w3)), [NOTICE(GONE.title, GONE.body, 'myOffers')]);
  });

  test('RP-10 (case 7) a SECOND report on a project already hidden hides nothing and tells nobody: the project\'s stamps and every inbox are as the first takedown left them', async () => {
    const s = await openScene();
    await takeDown(modA, await report(reporter, s.cu, s.req));
    const was = await row(s.req), wasTotal = await total(s.everyone);
    await takeDown(modB, await report(reporter, s.cu, s.req));
    assert.deepEqual(await row(s.req), was);
    assert.equal(await total(s.everyone), wasTotal);
  });

  test('RP-11 (case 11) an offer already REFUSED, WITHDRAWN, closed by a BLOCK or turned out by a HIRE is left as it is and is not told; the waiting one is cancelled and told', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu); await offer(req, q);
    const others = {};
    for (const [name, o] of [['refused', { status: 'rejected' }], ['withdrawn', { status: 'withdrawn' }], ['block', { status: 'rejected', block: true }], ['lost', { status: 'rejected', lost: true }]]) {
      others[name] = await mk(`مقاول ${name}`, { contractor: true }); await offer(req, others[name], o);
    }
    const was = await offers(req);
    await takeDown(modA, await report(reporter, cu, req));
    const now = await offers(req);
    for (const [name, c] of Object.entries(others)) {
      assert.deepEqual([now[c].status, now[c].mark, now[c].decided_at?.getTime()], [was[c].status, null, was[c].decided_at?.getTime()], `${name}: untouched`);
      assert.equal(await total([c]), 0, `${name}: not told`);
    }
    assert.equal(now[q].status, 'rejected'); assert.notEqual(now[q].mark, null);
    assert.equal((await inbox(q)).length, 1);
  });

  test('RP-12 (case 12) a customer SUSPENDED first (the project already off the board for her) is cancelled and told all the same: the set is not gated by `owner_visible`', async () => {
    const s = await openScene();
    await inEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [s.req]);
    await takeDown(modA, await report(reporter, s.cu, s.req));
    assert.equal((await row(s.req)).status, 'closed');
    assert.deepEqual(shape(await inbox(s.q1)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')]);
    assert.deepEqual(shape(await inbox(s.cu)), [NOTICE(W1_TITLE, W1_VISITS, 'myRequests')]);
    assert.deepEqual(shape(await inbox(s.iv)), [NOTICE(W23_TITLE, W3, null)]);
  });

  test('RP-13 (case 13) a contractor whose ACCOUNT IS DELETED: his offer is closed and marked, and nobody is written (not even his inbox)', async () => {
    const cu = await mk('عميل'), gone = await mk('مقاول غادر', { contractor: true }), live = await mk('مقاول', { contractor: true });
    const req = await project(cu); await offer(req, gone); await offer(req, live);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    await takeDown(modA, await report(reporter, cu, req));
    const o = await offers(req);
    assert.deepEqual([o[gone].status, o[gone].mark !== null, o[live].status], ['rejected', true, 'rejected']);
    assert.equal(await total([gone]), 0, 'a deleted account\'s inbox was written');
    assert.equal((await inbox(live)).length, 1);
  });
});

describe('RP (cont.): restore is refused (16), the customer may replace (17), nothing is done on a cancelled project (18, 19), the quote page (20), ETL (21)', () => {
  const draftOf = (details) => ({
    details, cityId, regionId, districtId: null, lat: null, lng: null, locationUrl: '', projectTypeKey: null, contractScope: null,
    budgetMin: 0, budgetMax: 0, isUrgent: false, specs: {},
  });
  const REPLACE = 'SELECT outcome, new_id FROM request_replace($1, $2, $3::jsonb, $4::smallint[], $5::jsonb, $6::jsonb)';
  const replace = async (who, old, details) => {
    await db.query("DELETE FROM rate_limits WHERE scope = 'request_replace'");
    return (await asApp(who, REPLACE, [old, `${TAG}new-${++n}`, JSON.stringify(draftOf(details)), [tradeId], '[]', '[]']))[0];
  };

  test('RP-14 (case 16, MC-28/MC-45) a RESTORE of a project a moderator cancelled is REFUSED `restore_cancelled` (23514) BEFORE it un-hides anything: the project stays hidden and marked, the report stays down, and it is never the project CHECK that refuses', async () => {
    const s = await openScene();
    const rid = await report(reporter, s.cu, s.req);
    await takeDown(modA, rid);
    const was = await row(s.req), wasTotal = await total(s.everyone);
    const r = await refusal(() => asMod(modB, 'SELECT report_restore($1)', [rid]));
    assert.deepEqual(r, { code: '23514', constraint: 'restore_cancelled' }, 'the refusal is the door\'s own, by name (a 500 naming the CHECK fails this)');
    assert.deepEqual(await row(s.req), was, 'the project was written');
    assert.deepEqual((await db.query('SELECT took_down, status::text AS status FROM reports WHERE id = $1', [rid])).rows[0], { took_down: true, status: 'resolved' }, 'the refused restore rolled the report\'s dismissal back');
    assert.equal(await total(s.everyone), wasTotal, 'a restore notice was written');
  });

  test('RP-15 (case 16, control) a restore of a takedown that only HID a project (a COMPLETED one) still works as it did: it comes back, the owner is told «أُعيد محتواك بعد المراجعة», the contractor «عاد الطلب متاحًا»', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu, { status: 'completed' }); await offer(req, q, { status: 'approved' });
    const rid = await report(reporter, cu, req);
    await takeDown(modA, rid);
    await asMod(modB, 'SELECT report_restore($1)', [rid]);
    assert.equal((await row(req)).deleted_at, null, 'the project did not come back');
    assert.deepEqual((await inbox(cu)).map((x) => x.title), [HIDDEN_TITLE, 'أُعيد محتواك بعد المراجعة']);
    assert.deepEqual((await inbox(q)).map((x) => [x.title, x.body, x.target_type, x.target_id]), [[GONE.title, GONE.body, null, null], ['عاد الطلب متاحًا', 'عاد الطلب الذي قدّمت عليه متاحًا.', 'request', req]]);
  });

  test('RP-16 (MC-S2: only a project WITHOUT the mark reaches the contractors\' put-back) the notice helper, called directly as a RESTORE for a project a moderator cancelled with its hire kept, tells the hired contractor nothing', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true });
    const req = await project(cu); const ah = await offer(req, h, { status: 'approved' }); await hire(req, cu, h, ah);
    const rid = await report(reporter, cu, req);
    await takeDown(modA, rid);
    const wasH = await total([h]);
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true)", [modB]); await db.query('SELECT report_tells_owner($1, true)', [rid]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await total([h]), wasH, 'the hired contractor was told the project is back');
    assert.deepEqual((await inbox(h)).map((x) => x.title), [W23_TITLE]);
  });

  test('RP-17 (case 17) AFTER a takedown the customer may REPLACE a project nobody was hired on (it is not `edit_hired`), and the invitee is told ONCE (W3), not again by the replacement; with a hire it is `edit_hired`', async () => {
    const s = await openScene();
    await takeDown(modA, await report(reporter, s.cu, s.req));
    assert.deepEqual((await inbox(s.iv)).map((x) => x.body), [W3]);
    const r = await replace(s.cu, s.req, 'ترميم فيلا مع إضافة غرفة جديدة وتعديل المدخل');
    assert.equal(r.outcome, 'replaced');
    assert.deepEqual((await inbox(s.iv)).map((x) => x.body), [W3], 'the invitee was told a second time, that the project was deleted');
    // a hired project cancelled by a moderator: the hire is cancelled with it, and the customer is told there is nothing to resend
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true });
    const req = await project(cu, { details: 'تمديد شبكة سباكة جديدة لحمامين ومطبخ' }); const ah = await offer(req, h, { status: 'approved' }); await hire(req, cu, h, ah);
    await takeDown(modA, await report(reporter, cu, req));
    assert.equal((await replace(cu, req, 'تمديد شبكة سباكة جديدة لحمامين ومطبخ مع سخانات')).outcome, 'edit_hired');
  });

  test('RP-18 (case 18) on a project a moderator cancelled, the customer cannot cancel, close or hire, her delete finds nothing, and nobody can propose a visit: each is refused BY NAME and nothing moves', async () => {
    const s = await openScene();
    await takeDown(modA, await report(reporter, s.cu, s.req));
    const was = await row(s.req), wasOffers = await offers(s.req);
    assert.deepEqual(await refusal(() => asApp(s.cu, 'SELECT request_cancel($1)', [s.req])), { code: '23503', constraint: 'request_is_yours' });
    assert.deepEqual(await refusal(() => asApp(s.cu, 'SELECT request_set_open($1, true)', [s.req])), { code: '23503', constraint: 'request_is_yours' });
    assert.equal((await asApp(s.cu, 'SELECT request_withdraw($1) AS r', [s.req]))[0].r, 'unknown', 'her delete finds a project that is already gone');
    assert.deepEqual(await refusal(() => asApp(s.cu, "SELECT application_decide($1, 'approved'::application_status, NULL)", [s.a3])), { code: '23514', constraint: 'project_open' });
    assert.deepEqual(await refusal(() => asApp(s.q3, "SELECT application_visit($1, 'proposed'::visit_status, now() + interval '2 days')", [s.a3])), { code: '23514', constraint: 'visit_quote_live' });
    assert.deepEqual(await row(s.req), was); assert.deepEqual(await offers(s.req), wasOffers);
  });

  test('RP-19 (case 19) the contractor on his CANCELLED offer: he cannot propose a visit, withdraw, or talk price; each is refused and nothing moves', async () => {
    const s = await openScene();
    await takeDown(modA, await report(reporter, s.cu, s.req));
    const was = await offers(s.req);
    const got = {
      visit: await refusal(() => asApp(s.q3, "SELECT application_visit($1, 'proposed'::visit_status, now() + interval '2 days')", [s.a3])),
      answer: await refusal(() => asApp(s.q1, "SELECT application_visit($1, 'confirmed'::visit_status, NULL)", [s.a1])),
      withdraw: await refusal(() => asApp(s.q3, 'SELECT application_withdraw($1)', [s.a3])),
      price: await refusal(() => asApp(s.q3, "SELECT application_round($1, 'counter'::round_kind, 240000, NULL, 'نص', NULL, NULL, NULL)", [s.a3])),
    };
    assert.deepEqual(got, {
      visit: { code: '23514', constraint: 'visit_quote_live' }, answer: { code: '23514', constraint: 'visit_quote_live' },
      withdraw: { code: '23514', constraint: 'quote_undecided' }, price: { code: '23514', constraint: 'quote_negotiable' } });
    assert.deepEqual(await offers(s.req), was);
  });

  test('RP-20 (case 20) the contractor\'s quote page, read again after the cancel (D12, what the push makes it do): the waiting offer is `rejected` carrying the mark, the HIRED one `approved` carrying it, and neither offers him a visit; a project it is NOT is untouched', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true }), w = await mk('مقاول ب', { contractor: true });
    const req = await project(cu); const ah = await offer(req, h, { status: 'approved', visit: 'confirmed' }); await offer(req, w);
    await hire(req, cu, h, ah);
    const other = await project(cu, { details: 'تركيب أرضيات رخام وبورسلين' }); await offer(other, w);
    const quote = (who, r) => viaCore(who, (tx) => myQuote(tx, r));
    assert.deepEqual([(await quote(w, req))?.status, (await quote(w, req))?.cancelledByModerator], ['pending', false], 'CONTROL: before');
    await takeDown(modA, await report(reporter, cu, req));
    const qw = await quote(w, req), qh = await quote(h, req);
    assert.deepEqual([qw.status, qw.cancelledByModerator, qw.visitStatus], ['rejected', true, 'none']);
    assert.deepEqual([qh.status, qh.cancelledByModerator, qh.visitStatus], ['approved', true, 'none']);
    const o = await quote(w, other);
    assert.deepEqual([o.status, o.cancelledByModerator], ['pending', false], 'another project of the same customer is untouched');
    assert.equal((await row(other)).status, 'open');
    // «عروضي»: the cancelled project is out of sight (`request: null`), and each marked offer is «ملغي» whatever its status (the waiting one rejected, the hired one approved); the other project's offer is still «نشط»
    const mineW = (await viaCore(w, (tx) => myOffers(tx, {}))).items, mineH = (await viaCore(h, (tx) => myOffers(tx, {}))).items;
    const byRequest = (items, r) => items.find((i) => i.requestId === r);
    assert.deepEqual([byRequest(mineW, req)?.chip, byRequest(mineW, req)?.request, byRequest(mineW, req)?.cancelledByModerator], ['cancelled', null, true], 'the waiting offer\'s card');
    assert.deepEqual([byRequest(mineH, req)?.chip, byRequest(mineH, req)?.request, byRequest(mineH, req)?.cancelledByModerator], ['cancelled', null, true], 'the hired offer\'s card');
    assert.equal(byRequest(mineW, other)?.chip, 'open', 'CONTROL: the other project\'s offer');
    const counts = (await viaCore(w, (tx) => myOffers(tx, {}))).counts;
    assert.deepEqual([counts.cancelled, counts.closed, counts.open], [1, 0, 1], 'the chips partition: the marked offer is in «ملغي» alone');
  });
});

describe('RP (cont.): who a saver is, at both doors (MC-1: the project is written BEFORE the offers)', () => {
  for (const [door, take] of [['the review door', (s) => refuse(modA, s.req, NOTE)], ['the report door', async (s) => takeDown(modA, await report(reporter, s.cu, s.req))]]) {
    test(`RP-25 (${door}) a saver who also HOLDS A WAITING OFFER is told once, by W2: the saver's notice reads the offers at the moment of the project's UPDATE, so the project is written first; a saver who was INVITED is told W3 only`, async () => {
      const cu = await mk('عميل'), holder = await mk('حافظ ومقدّم', { contractor: true }), invited = await mk('حافظ ومدعو', { contractor: true }), plain = await mk('حافظ');
      const s = { cu, req: await project(cu) };
      await offer(s.req, holder); await invite(s.req, invited);
      for (const who of [holder, invited, plain]) await save(s.req, who);
      await take(s);
      assert.deepEqual(shape(await inbox(holder)), [NOTICE(W23_TITLE, W2, 'myOffers')], 'a saver who holds an offer was told twice (or only by the saver\'s notice)');
      assert.deepEqual(shape(await inbox(invited)), [NOTICE(W23_TITLE, W3, null)]);
      assert.deepEqual((await inbox(plain)).map((x) => x.title), [SAVER.title], 'CONTROL: the plain saver is told, once');
    });
  }
});

describe('RP (cont.): a RACE (plan section 7): the project\'s lock is the order', () => {
  const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, rows: r.rows }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
    new Promise((resolve) => setTimeout(() => resolve({ pending: true }), ms).unref())]);
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return false;
  };
  test('RP-26 a visit PROPOSED in the same moment: the proposal holds the project, the review door queues at the project\'s row (seen in pg_locks), and when the proposal commits the cancel ENDS that visit and says so, in W2 and in W1', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu); const a = await offer(req, q);
    const proposing = await connect(APP_URL), moderating = await connect(APP_URL);
    try {
      await proposing.query('BEGIN');
      await proposing.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id','',true)", [q]);
      await proposing.query("SELECT application_visit($1, 'proposed'::visit_status, now() + interval '2 days')", [a]);        // done, not committed
      await moderating.query('BEGIN');
      await moderating.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [modA, modSession.get(modA)]);
      const pid = (await moderating.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const waiting = settle(moderating.query("SELECT request_review($1, 'rejected'::request_status, $2)", [req, NOTE]));
      assert.equal(await waitBlocked(pid), true, 'the review door did not queue at the project: the overlap was not made');
      await proposing.query('COMMIT');
      const end = await waiting;
      assert.equal(end.ok, true, JSON.stringify(end));
      await moderating.query('COMMIT');
    } finally {
      await proposing.query('ROLLBACK').catch(() => {}); await moderating.query('ROLLBACK').catch(() => {});
      await proposing.end(); await moderating.end();
    }
    assert.equal((await offers(req))[q].visit, 'none', 'the visit the proposal committed first was not ended by the cancel');
    assert.deepEqual(shape(await inbox(q)), [NOTICE(W23_TITLE, W2_VISIT, 'myOffers')]);
    // (the customer's inbox holds the proposal's own notice too, «طلب معاينة للموقع»: it is the contractor's, not the cancel's)
    assert.deepEqual(shape((await inbox(cu)).filter((x) => x.title === W1_TITLE)), [NOTICE(W1_TITLE, `تم إلغاء مشروع "${LABEL}" بقرار من المشرف، وأُلغيت المعاينات: ${NOTE}${RESEND}`, 'myRequests')]);
  });

  test('RP-27 the customer DELETES her project in the same moment: her delete holds the project, the review door queues at its row, and when she commits the door finds it gone (`request_reviewable`): nothing is cancelled, marked or told by the moderator', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu); await offer(req, q);
    const deleting = await connect(APP_URL), moderating = await connect(APP_URL);
    let end;
    try {
      await deleting.query('BEGIN');
      await deleting.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id','',true)", [cu]);
      assert.equal((await deleting.query('SELECT request_withdraw($1) AS r', [req])).rows[0].r, 'withdrawn');             // done, not committed
      await moderating.query('BEGIN');
      await moderating.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [modA, modSession.get(modA)]);
      const pid = (await moderating.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const waiting = settle(moderating.query("SELECT request_review($1, 'rejected'::request_status, $2)", [req, NOTE]));
      assert.equal(await waitBlocked(pid), true, 'the review door did not queue at the project: the overlap was not made');
      await deleting.query('COMMIT');
      end = await waiting;
    } finally {
      await deleting.query('ROLLBACK').catch(() => {}); await moderating.query('ROLLBACK').catch(() => {});
      await deleting.end(); await moderating.end();
    }
    assert.deepEqual(end, { code: '23503', constraint: 'request_reviewable' });
    const r = await row(req);
    assert.deepEqual([r.status, r.mark, r.deleted_at !== null, r.cancelled_at], ['open', null, true, null], 'the moderator wrote a project the customer had deleted');
    assert.equal((await offers(req))[q].mark, null);
    assert.ok(!(await inbox(q)).some((x) => x.title === W23_TITLE), 'a contractor was told by the moderator that a project was cancelled that the customer had already deleted (her own delete told him: that is hers)');
    assert.ok(!(await inbox(cu)).some((x) => x.title === W1_TITLE), 'the customer was told a moderator cancelled a project she had deleted');
  });
});

describe('RP (cont.): an invitee who ALSO sent an offer is a contractor with an offer, not an invitee', () => {
  for (const [door, take] of [['the review door', (s) => refuse(modA, s.req, NOTE)], ['the report door', async (s) => takeDown(modA, await report(reporter, s.cu, s.req))]]) {
    test(`RP-28 (${door}) a contractor invited to the project who also quoted is told W2 ONCE (his offer), never W3; one invited who withdrew his offer is a contractor who quoted too: nobody writes him (his offer was closed by himself)`, async () => {
      const cu = await mk('عميل'), both = await mk('مدعو ومقدّم', { contractor: true }), gone = await mk('مدعو سحب', { contractor: true });
      const s = { cu, req: await project(cu) };
      await offer(s.req, both); await offer(s.req, gone, { status: 'withdrawn' });
      await invite(s.req, both); await invite(s.req, gone);
      await take(s);
      assert.deepEqual(shape(await inbox(both)), [NOTICE(W23_TITLE, W2, 'myOffers')], 'an invitee with an offer was told as an invitee, or twice');
      assert.deepEqual(await inbox(gone), [], 'an invitee who quoted and withdrew was told: his offer was not the cancel\'s, and he is not an invitee who never quoted');
    });
  }
});

describe('RP (cont.): ONE clock by value, and a project ALREADY HIDDEN at another time (the lead\'s hand-over of the MC-S1 review: the project CHECK holds the mark, cancelled_at and deleted_at EQUAL)', () => {
  /** The stamps as TEXT (microseconds: a JS Date keeps milliseconds). */
  const stamps = async (req) => (await db.query(
    `SELECT q.deleted_at::text AS deleted, q.cancelled_at::text AS cancelled, q.cancelled_by_moderator_at::text AS mark, q.reviewed_at::text AS reviewed, q.status::text AS status FROM requests q WHERE q.id = $1`, [req])).rows[0];
  /** Everything a takedown could change about a scene: the project's stamps, every offer, and every inbox (title and body). */
  const state = async (s) => {
    const inboxes = {};
    for (const who of s.everyone) inboxes[who] = (await inbox(who)).map((x) => `${x.title}|${x.body}`);
    const offerRows = (await db.query(`SELECT contractor_id, status::text AS status, cancelled_by_moderator_at::text AS mark, decided_at::text AS decided, visit_status::text AS visit FROM applications WHERE request_id = $1 ORDER BY id`, [s.req])).rows;
    return { stamps: await stamps(s.req), offers: offerRows, inboxes, engagements: (await db.query('SELECT cancelled_at::text AS c FROM engagements WHERE request_id = $1', [s.req])).rows };
  };
  const callHelper = async (rid, flag, as = modA) => {
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true)", [as]); await db.query('SELECT report_tells_owner($1, $2)', [rid, flag]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const callCancel = async (req) => (await db.query('SELECT cancelled, visits_ended, hire_ended FROM project_cancel_by_moderator($1, $2)', [req, modA])).rows[0];

  test('RP-30 (4) ONE clock at the REPORT door, by value as text: the hide (`report_resolve`\'s own now()), the project\'s cancelled_at, the mark, every offer\'s mark and decision, the engagement\'s cancel, the report\'s took_down_at and resolved_at are ONE string', async () => {
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true }), w = await mk('مقاول ب', { contractor: true });
    const req = await project(cu); const ah = await offer(req, h, { status: 'approved', visit: 'confirmed' }); await offer(req, w, { visit: 'proposed' });
    await hire(req, cu, h, ah);
    const rid = await report(reporter, cu, req);
    await takeDown(modA, rid);
    const p = await stamps(req);
    assert.ok(p.mark && p.mark === p.deleted && p.mark === p.cancelled, `the project: ${JSON.stringify(p)}`);
    const one = (await db.query(
      `SELECT r.took_down_at::text AS took, r.resolved_at::text AS resolved FROM reports r WHERE r.id = $1`, [rid])).rows[0];
    assert.deepEqual([one.took, one.resolved], [p.mark, p.mark], 'the report\'s own stamps are the hide\'s now()');
    const rows = (await db.query(`SELECT cancelled_by_moderator_at::text AS mark, decided_at::text AS decided, status::text AS status FROM applications WHERE request_id = $1 ORDER BY id`, [req])).rows;
    const [hired, waiting] = [rows.find((x) => x.status === 'approved'), rows.find((x) => x.status === 'rejected')];
    assert.equal(hired.mark, p.mark, 'the hired offer\'s mark'); assert.equal(waiting.mark, p.mark, 'the waiting offer\'s mark'); assert.equal(waiting.decided, p.mark, 'the waiting offer\'s decision');
    assert.equal((await db.query('SELECT cancelled_at::text AS c FROM engagements WHERE request_id = $1', [req])).rows[0].c, p.mark, 'the engagement\'s cancel');
  });

  test('RP-31 (4) ONE clock at the REVIEW door, by value as text: the door\'s own review stamp, the project\'s cancelled_at, deleted_at and the mark, and every offer\'s mark and decision are ONE string', async () => {
    const s = await openScene();
    await refuse(modA, s.req, NOTE);
    const p = await stamps(s.req);
    assert.ok(p.mark && p.mark === p.deleted && p.mark === p.cancelled && p.mark === p.reviewed, `the project: ${JSON.stringify(p)}`);
    const rows = (await db.query(`SELECT cancelled_by_moderator_at::text AS mark, decided_at::text AS decided FROM applications WHERE request_id = $1`, [s.req])).rows;
    for (const r of rows) assert.deepEqual([r.mark, r.decided], [p.mark, p.mark]);
  });

  test('RP-32 (4) the LIVE text of `report_resolve` hides with `now()` read once (`v_now`), writes that same value into the project and into the report, and never reads `clock_timestamp()` for the hide (its one use is the outbox\'s dedupe key)', async () => {
    const [src] = await installed('report_resolve');
    assert.ok(src.includes('v_now timestamptz := now()'), 'v_now is not now()');
    assert.ok(/quote_literal\(v_now\)/.test(src) && /took_down_at = CASE WHEN hidden > 0 THEN v_now/.test(src), 'the hide and the report do not both write v_now');
    const uses = [...src.matchAll(/clock_timestamp\(\)/g)].map((m) => m.index);
    assert.equal(uses.length, 1, 'clock_timestamp() is read more than once');
    assert.ok(uses[0] > src.indexOf('outbox_emit'), 'the one clock_timestamp() is not the outbox\'s');
    assert.ok(src.includes('IF hidden > 0 THEN PERFORM report_tells_owner(p_report, false); END IF;'), 'the owner\'s notice (and so the cancel) is not asked only when this takedown hid something (hidden > 0)');
  });

  test('RP-33 (1, 2, 3) a project the CUSTOMER deleted EARLIER (another time): the report door hides nothing and writes nothing; the review door cannot reach it; the helper and the cancel called DIRECTLY on it do not cancel: no CHECK violation, no mark, no W1/W2/W3, the customer\'s own stamp untouched', async () => {
    const s = await openScene();
    assert.equal((await asApp(s.cu, 'SELECT request_withdraw($1) AS r', [s.req]))[0].r, 'withdrawn');
    const was = await state(s);
    assert.ok(was.stamps.deleted && !was.stamps.mark && !was.stamps.cancelled, 'the fixture: hidden by its owner, at her own time');
    // the report door: a verdict on a project that is already gone hides nothing (hidden = 0), so the owner's notice, and the cancel, are never asked
    const rid = await report(reporter, s.cu, s.req);
    await takeDown(modA, rid);
    assert.deepEqual((await db.query('SELECT took_down, status::text AS s FROM reports WHERE id = $1', [rid])).rows[0], { took_down: false, s: 'resolved' }, 'the report claims a takedown it did not make');
    assert.deepEqual(await state(s), was, 'the report door wrote something');
    // the review door reads live projects only
    assert.deepEqual(await refusal(() => refuse(modA, s.req, NOTE)), { code: '23503', constraint: 'request_reviewable' });
    assert.deepEqual(await state(s), was, 'the review door wrote something');
    // the cancel, asked directly: not a project this takedown hides, so it takes nothing
    assert.deepEqual(await callCancel(s.req), { cancelled: false, visits_ended: 0, hire_ended: false });
    assert.deepEqual(await state(s), was, 'the cancel wrote something');
    // the notice helper, asked directly (it has no `hidden` test of its own): today\'s words only, never W1, W2 or W3, and never a CHECK violation
    await callHelper(rid, false);
    const after = await state(s);
    assert.deepEqual([after.stamps, after.offers.map((o) => o.mark), after.engagements], [was.stamps, was.offers.map((o) => o.mark), was.engagements], 'the helper marked or stamped something');
    for (const who of s.everyone) {
      const titles = (await inbox(who)).map((x) => x.title);
      assert.ok(!titles.includes(W1_TITLE) && !titles.includes(W23_TITLE), `a cancel notice reached ${who}`);
    }
  });

  test('RP-34 (1, 2) a project hidden EARLIER by a takedown the loader recorded (a legacy open project with its report: took_down_at = deleted_at, before 0533), and one an earlier takedown only HID (a completed project): a second report hides nothing, and the cancel asked directly takes nothing', async () => {
    const legacy = await openScene();
    await inEtl(`UPDATE requests SET deleted_at = now() - interval '3 days' WHERE id = $1`, [legacy.req]);
    await inEtl(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_at, took_down, took_down_at)
                 SELECT $1, $2, 'askedService', 'scam', r.id, 'قديم', 'resolved', now(), true, r.deleted_at FROM requests r WHERE r.id = $3`, [reporter, legacy.cu, legacy.req]);
    const cu = await mk('عميل'), h = await mk('مقاول', { contractor: true });
    const done = { cu, req: await project(cu, { status: 'completed' }), everyone: [cu, h] };
    await offer(done.req, h, { status: 'approved', visit: 'confirmed' });
    await takeDown(modA, await report(reporter, cu, done.req));                   // the first takedown: hide only
    for (const s of [legacy, done]) {
      const was = await state(s);
      await takeDown(modB, await report(reporter, s.cu, s.req));                  // the second: nothing to hide
      assert.deepEqual(await state(s), was, 'a second takedown wrote something');
      assert.deepEqual(await callCancel(s.req), { cancelled: false, visits_ended: 0, hire_ended: false });
      assert.deepEqual(await state(s), was, 'the cancel took a project that was hidden at another time');
    }
  });
});

describe('RP (cont.): the cancel definer itself: ETL (21), the states it does not take, its arguments, its grants', () => {
  const cancel = async (req, by = modA) => (await db.query('SELECT cancelled, visits_ended, hire_ended FROM project_cancel_by_moderator($1, $2)', [req, by])).rows[0];
  const inEtlCall = async (req) => { await db.query('BEGIN'); try { await db.query("SELECT set_config('app.role','etl',true)"); const r = (await db.query('SELECT cancelled, visits_ended, hire_ended FROM project_cancel_by_moderator($1, $2)', [req, modA])).rows[0]; await db.query('COMMIT'); return r; } catch (e) { await db.query('ROLLBACK'); throw e; } };

  test('RP-21 (case 21, MC-21) in ETL mode the definer RETURNS FIRST: nothing ends, nobody is told, and the answer says nothing was cancelled; the SAME call outside ETL mode cancels (the paired control)', async () => {
    const s = await openScene();
    const was = await row(s.req), wasOffers = await offers(s.req), wasTotal = await total(s.everyone);
    assert.deepEqual(await inEtlCall(s.req), { cancelled: false, visits_ended: 0, hire_ended: false });
    assert.deepEqual(await row(s.req), was); assert.deepEqual(await offers(s.req), wasOffers); assert.equal(await total(s.everyone), wasTotal);
    assert.deepEqual(await cancel(s.req), { cancelled: true, visits_ended: 2, hire_ended: false }, 'CONTROL: the same call, outside ETL mode');
    assert.equal((await row(s.req)).status, 'closed');
    assert.deepEqual((await inbox(s.iv)).map((x) => x.body), [W3]);
  });

  test('RP-22 the definer takes only a project that was PUBLISHED, is not cancelled and is not deleted by anybody earlier: a completed one, one the customer cancelled, one never published and one the customer DELETED each answer cancelled = false, and nothing is marked or told (MC-8, MC-8b, MC-9)', async () => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const states = {
      completed: await project(cu, { status: 'completed' }), customerCancelled: await project(cu, { status: 'closed', cancelled: true }),
      neverPublished: await project(cu, { status: 'pending', published: false }), deletedEarlier: await project(cu),
    };
    await inEtl("UPDATE requests SET deleted_at = now() - interval '1 hour' WHERE id = $1", [states.deletedEarlier]);
    for (const req of Object.values(states)) await offer(req, await mk('مقاول', { contractor: true }), { status: 'approved' });
    const wasRows = {}, wasOffers = {};
    for (const [k, req] of Object.entries(states)) { wasRows[k] = await row(req); wasOffers[k] = await offers(req); }
    for (const [k, req] of Object.entries(states)) {
      assert.deepEqual(await cancel(req), { cancelled: false, visits_ended: 0, hire_ended: false }, k);
      assert.deepEqual(await row(req), wasRows[k], `${k}: the project was written`);
      assert.deepEqual(await offers(req), wasOffers[k], `${k}: an offer was marked or moved`);
    }
    assert.equal((await db.query(`SELECT count(*) AS c FROM notifications WHERE account_id IN (SELECT contractor_id FROM applications WHERE request_id = ANY($1))`, [Object.values(states)])).rows[0].c, '0');
    void q;
  });

  test('RP-23 the definer REFUSES a call that names no project or no moderator (22023 cancel_required) before it writes anything', async () => {
    const s = await openScene();
    const was = await row(s.req);
    for (const args of [[null, modA], [s.req, null], [null, null]]) {
      assert.deepEqual(await refusal(() => db.query('SELECT * FROM project_cancel_by_moderator($1, $2)', args)), { code: '22023', constraint: 'cancel_required' });
    }
    assert.deepEqual(await row(s.req), was);
  });

  test('RP-24 (MC-25) the definer is the OWNER\'s alone: neither the app, nor the worker, nor the read-only role, nor PUBLIC may call it, and the app role is refused when it tries', async () => {
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      assert.equal((await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS ok', [role, 'project_cancel_by_moderator(uuid, uuid)'])).rows[0].ok, false, role);
    }
    assert.equal((await db.query("SELECT has_function_privilege('mokawlon_owner', 'project_cancel_by_moderator(uuid, uuid)', 'EXECUTE') AS ok")).rows[0].ok, true);
    assert.equal((await db.query("SELECT (aclexplode(proacl)).grantee = 0 AS public FROM pg_proc WHERE proname = 'project_cancel_by_moderator'")).rows.some((r) => r.public), false, 'PUBLIC holds EXECUTE');
    const s = await openScene();
    const r = await refusal(() => asMod(modA, 'SELECT * FROM project_cancel_by_moderator($1, $2)', [s.req, modA]));
    assert.equal(r.code, '42501', 'even an elevated moderator cannot call the cancel directly: only the two doors can');
    assert.equal((await row(s.req)).status, 'open');
  });
});

// ======================================================================================================================================================
// FIX ROUND 1 (3 Dec 2026; the opus review's LOW-2, LOW-3, NIT-2): the legacy restore, W1's composed parts by value, and the note's trailing full stops.
describe('FIX1: a LEGACY takedown is restored as it always was (LOW-2)', () => {
  test('RP-35 (review LOW-2) a takedown made BEFORE this migration of an OPEN project (unmarked, `deleted_at` = the report\'s `took_down_at`) is restored: open again, its offers and visits untouched, the contractors told «عاد الطلب متاحًا» (opens the project), the customer «أُعيد محتواك بعد المراجعة», and NO W1, W2 or W3 (WD-7: a restore that called the cancel would CANCEL the project and tell everybody)', async () => {
    const s = await openScene();
    await inEtl(`UPDATE requests SET deleted_at = now() - interval '3 days' WHERE id = $1`, [s.req]);
    const rid = randomUUID();
    await inEtl(`INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_at, took_down, took_down_at)
                 SELECT $1, $2, $3, 'askedService', 'scam', r.id, 'قديم', 'resolved', now(), true, r.deleted_at FROM requests r WHERE r.id = $4`, [rid, reporter, s.cu, s.req]);
    const was = await offers(s.req);
    assert.deepEqual([(await stampsText(s.req)).mark, (await stampsText(s.req)).cancelled], [null, null], 'the fixture: a takedown recorded before the cancel existed');
    await asMod(modB, 'SELECT report_restore($1)', [rid]);
    const r = await row(s.req);
    assert.deepEqual([r.status, r.mark, r.cancelled_at, r.deleted_at], ['open', null, null, null], 'the project did not come back as it was');
    const now = await offers(s.req);
    for (const q of [s.q1, s.q2, s.q3]) assert.deepEqual([now[q].status, now[q].mark, now[q].visit, now[q].decided_at], [was[q].status, null, was[q].visit, was[q].decided_at], `offer ${q} was touched`);
    const BACK = (title, body, target) => ({ type: 'moderation', title, body, target_type: 'request', target_id: target, opens: null, actor_id: null, by_system: true, application_id: null });
    for (const q of [s.q1, s.q2, s.q3]) assert.deepEqual(shape(await inbox(q)), [BACK('عاد الطلب متاحًا', 'عاد الطلب الذي قدّمت عليه متاحًا.', s.req)], 'the waiting contractor');
    assert.deepEqual(shape(await inbox(s.cu)), [BACK('أُعيد محتواك بعد المراجعة', 'أُعيد طلبك بعد المراجعة.', s.req)], 'the customer, as today');
    for (const who of s.everyone) {
      const titles = (await inbox(who)).map((x) => x.title);
      assert.ok(!titles.includes(W1_TITLE) && !titles.includes(W23_TITLE), `a cancel notice reached ${who} at a restore`);
    }
  });
});

describe('FIX1: W1\'s composed parts, by value, at both doors (LOW-3), and the note\'s trailing full stops (NIT-2)', () => {
  /** The customer's W1 body after the review door refused (or the report door took down) a project of this text; one waiting offer so the cancel has somebody to tell. */
  const body = async (door, details, note = NOTE) => {
    const cu = await mk('عميل'), q = await mk('مقاول', { contractor: true });
    const req = await project(cu, { details }); await offer(req, q);
    if (door === 'review') await refuse(modA, req, note); else await takeDown(modA, await report(reporter, cu, req));
    const got = (await inbox(cu)).filter((x) => x.title === W1_TITLE);
    assert.equal(got.length, 1, 'one W1');
    return { text: got[0].body, req };
  };
  const OF = (label, note) => `تم إلغاء ${label} بقرار من المشرف${note ? `: ${note}` : ''}${RESEND}`;

  test('RV-15 (LOW-3) the review door: a note longer than 80 is cut at 80 with «…»; a project text longer than 40 is cut at 40 with «…»; a blank text says «أحد مشاريعك»; a text that starts with new lines is trimmed', async () => {
    assert.equal((await body('review', LABEL, 'ا'.repeat(100))).text, OF(`مشروع "${LABEL}"`, `${'ا'.repeat(80)}…`), 'the note, cut at 80');
    assert.equal((await body('review', 'ا'.repeat(80))).text, OF(`مشروع "${'ا'.repeat(40)}…"`, NOTE), 'the text, cut at 40');
    assert.equal((await body('review', '   ')).text, OF('أحد مشاريعك', NOTE), 'a blank text');
    assert.equal((await body('review', '\n\n\n' + LABEL)).text, OF(`مشروع "${LABEL}"`, NOTE), 'a text starting with new lines');
    assert.equal((await body('review', LABEL, 'ا'.repeat(80))).text, OF(`مشروع "${LABEL}"`, 'ا'.repeat(80)), 'CONTROL: a note of exactly 80 is not cut');
  });

  test('RP-36 (LOW-3) the report door: a project text longer than 40, a blank text and a text that starts with new lines, by value (it carries no note)', async () => {
    assert.equal((await body('report', 'ا'.repeat(80))).text, OF(`مشروع "${'ا'.repeat(40)}…"`, null));
    assert.equal((await body('report', '   ')).text, OF('أحد مشاريعك', null));
    assert.equal((await body('report', '\n\n\n' + LABEL)).text, OF(`مشروع "${LABEL}"`, null));
  });

  test('RV-16 (NIT-2) the COMPOSED note drops its trailing full stops (the notice never shows «..»), and ONLY there: the stored review note is as the moderator wrote it; a note of full stops alone leaves no «: »; inner full stops stay', async () => {
    const stored = async (req) => (await db.query('SELECT review_note FROM requests WHERE id = $1', [req])).rows[0].review_note;
    for (const [note, shown] of [['الصور غير واضحة.', 'الصور غير واضحة'], ['الصور غير واضحة...', 'الصور غير واضحة'], ['ب.ج.', 'ب.ج'], ['...', null]]) {
      const b = await body('review', LABEL, note);
      assert.equal(b.text, OF(`مشروع "${LABEL}"`, shown), JSON.stringify(note));
      assert.ok(!b.text.includes('..'), `«..» in ${b.text}`);
      assert.equal(await stored(b.req), note, 'the stored review note changed');
    }
  });

  test('RV-17 (NIT-5) a RAW-API note (the app and the site trim every white space first) is trimmed in the COMPOSED note with `app_trim`, before the cut and before the full stops go: a note ending in «.» and a new line, in «.» and a no-break space, one that starts with new lines, one wrapped in no-break, new-line and em spaces, and a long one behind new lines (cut at 80 AFTER the trim); the STORED review note is exactly what was sent', async () => {
    const stored = async (req) => (await db.query('SELECT review_note FROM requests WHERE id = $1', [req])).rows[0].review_note;
    for (const [note, shown] of [
      ['الصور غير واضحة.\n', NOTE], ['الصور غير واضحة. ', NOTE], ['\n\nالصور غير واضحة', NOTE], [' \n الصور غير واضحة.  ', NOTE],
      ['\n\n' + 'ا'.repeat(100), `${'ا'.repeat(80)}…`]]) {
      const b = await body('review', LABEL, note);
      assert.equal(b.text, OF(`مشروع "${LABEL}"`, shown), JSON.stringify(note));
      assert.equal(await stored(b.req), note, 'the stored review note changed');
    }
  });
});

// ======================================================================================================================================================
// M: the three restated bodies are the LAST MIGRATION'S text with ONLY the planned lines changed (0437 M's method: the previous file against the installed body), and the facts.
/** The lines of `a` that are not in `b` (LCS over lines), and the lines `b` adds. */
const lineDiff = (a, b) => {
  const A = a.split('\n'), B = b.split('\n');
  const dp = Array.from({ length: A.length + 1 }, () => new Int32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const removed = [], added = []; let i = 0, j = 0;
  while (i < A.length && j < B.length) { if (A[i] === B[j]) { i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) removed.push(A[i++]); else added.push(B[j++]); }
  while (i < A.length) removed.push(A[i++]); while (j < B.length) added.push(B[j++]);
  return { removed, added };
};
/** The body of the LAST `CREATE [OR REPLACE] FUNCTION name(` in `file`: the text between its dollar quotes. */
const lastBody = (file, name) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8'); let out = null;
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index)); const start = m.index + open.index + open[0].length;
    out = sql.slice(start, sql.indexOf(open[1], start));
  }
  assert.ok(out, `${file}: no ${name}`);
  return out;
};
const installed = async (name) => (await db.query('SELECT prosrc FROM pg_proc WHERE pronamespace = \'public\'::regnamespace AND proname = $1', [name])).rows.map((r) => r.prosrc);

describe('M: only the planned lines changed, and the facts', () => {
  const PREVIOUS = {
    request_review: '_a_project_decision_is_told_once_and_a_turned_out_quote_opens_my_offers.sql',
    report_tells_owner: '_a_rating_notice_reaches_the_living_and_opens_a_page_that_exists.sql',
    report_restore: '_a_refused_or_taken_down_project_is_replaced_by_a_new_one.sql',
  };
  // The lines each restated body LOSES, written down here from the plan (the other lines are the previous text, byte for byte), and how many it GAINS.
  const LOSES = {
    request_review: [
      "  IF r.status IS DISTINCT FROM p_status OR (p_status = 'rejected' AND note_ IS DISTINCT FROM coalesce(r.review_note, '')) THEN",
      '  -- 0400 (NOTIFY-ALL D4): a project turned out of view, or put back into it, tells the contractors whose quote is waiting on it:',
      '  -- a PENDING quote only (an answered or a withdrawn one has been answered), on an account that is not deleted, never the',
      '  -- moderator. Turned out, it opens nothing: row security hides a rejected project from them (0309), so a page named here',
      '  -- would be one that is not there. Put back (it was published once, so this is no first publication and the announcement',
      '  -- below does not run for it), it opens the project.',
      "  IF (r.status = 'open' AND p_status = 'rejected')",
      "     OR (r.status = 'rejected' AND p_status = 'open' AND r.published_at IS NOT NULL) THEN",
      "           CASE WHEN p_status = 'open' THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,",
      "           CASE WHEN p_status = 'open' THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,",
      "           CASE WHEN p_status = 'open' THEN 'request'::notification_target END,",
      "           CASE WHEN p_status = 'open' THEN p_id END,",
      '           -- Turned out, it opens «عروضي», where their quote on it now shows, as the same words after a report\'s takedown',
      '           -- open it (report_tells_owner, 0452); it opened nothing (0466).',
      "           CASE WHEN p_status <> 'open' THEN 'myOffers'::notification_place END,",
    ],
    report_tells_owner: [
      '    FROM accounts a WHERE a.id = r.reported_id AND a.deleted_at IS NULL;',
      "  IF r.kind = 'askedService' THEN",
      "           CASE WHEN p_restored THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,",
      "     WHERE q.id = r.content_id AND q.status IN ('open', 'closed', 'inProgress', 'completed') AND q.owner_visible;",
    ],
    report_restore: [],
  };
  const GAINS = { request_review: 40, report_tells_owner: 34, report_restore: 5 };

  for (const fn of Object.keys(PREVIOUS)) {
    test(`M-1 ${fn}: the installed body is the previous migration's text with exactly the lines the plan names lost and ${GAINS[fn]} gained; one overload`, async () => {
      const previous = FILES.find((f) => f.endsWith(PREVIOUS[fn]));
      assert.ok(previous, `the previous migration of ${fn} is not here`);
      const now = await installed(fn);
      assert.equal(now.length, 1, 'one overload');
      // THIS file's body against the previous one (not the installed one: a later migration may restate the function, as 0538 does request_review).
      const d = lineDiff(lastBody(previous, fn), lastBody(FILE, fn));
      assert.deepEqual(d.removed, LOSES[fn], `${fn}: a line other than the planned ones changed`);
      assert.equal(d.added.length, GAINS[fn], `${fn}: ${d.added.length} lines gained`);
      // and the file says what the database says (no drift between the migration's text and what ran): the LAST migration that defines the function is the installed one.
      const latest = [...FILES].reverse().find((f) => new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${fn}\\(`, 'm').test(readFileSync(join(MIGRATIONS, f), 'utf8')));
      assert.equal(now[0], lastBody(latest, fn), `${fn}: the installed body is not the last migration's (${latest})`);
    });
  }

  test('M-2 the facts: the definer, its search path, its return type and who may call each of the four (the replaced ones keep the grants they had; the new one has none but the owner)', async () => {
    const want = {
      project_cancel_by_moderator: { ret: 'record', app: false },
      request_review: { ret: 'integer', app: true },
      report_tells_owner: { ret: 'void', app: false },
      report_restore: { ret: 'void', app: true },
    };
    for (const [fn, w] of Object.entries(want)) {
      const rows = (await db.query(
        `SELECT p.oid::regprocedure::text AS sig, p.prosecdef, p.proconfig, pg_get_function_result(p.oid) AS ret, pg_get_userbyid(p.proowner) AS owner,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, (SELECT bool_or(a.grantee = 0) FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a) AS public
           FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = $1`, [fn])).rows;
      assert.equal(rows.length, 1, `${fn}: one overload`);
      const r = rows[0];
      assert.deepEqual([r.prosecdef, r.proconfig, r.owner, r.app, r.worker, r.ro, r.public], [true, ['search_path=public'], 'mokawlon_owner', w.app, false, false, false], fn);
      assert.ok(r.ret.startsWith(w.ret), `${fn}: returns ${r.ret}`);
    }
  });

  test('M-3 the cancel\'s statements run in the order the plan makes the contract: ETL first, the PROJECT first of the writes, then the visits, the offers, the engagement, then the invitees; no statement touches `conversations` or `can_review`', async () => {
    const [body] = await installed('project_cancel_by_moderator');
    const at = (needle) => { const i = body.indexOf(needle); assert.ok(i >= 0, needle); return i; };
    const order = ['app_is_etl()', 'UPDATE requests q', "UPDATE applications o SET visit_status = 'none'", "UPDATE applications o SET status = 'rejected'", 'UPDATE engagements e', 'FROM request_invitations i'].map(at);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the order moved');
    assert.ok(order[0] < order[1] && !/\bUPDATE\b/.test(body.slice(0, order[1]).replace(/--.*$/gm, '')), 'a write comes before the project UPDATE');
    assert.ok(!/conversations|can_review|review_write/.test(body.replace(/--.*$/gm, '')), 'the cancel touches a chat or a rating');
    assert.ok(!/clock_timestamp|statement_timestamp/.test(body.replace(/--.*$/gm, '')), 'ONE now()');
    assert.ok(!/application_id/.test(body.replace(/--.*$/gm, '').replace(/o\.application_id/g, '')), 'a notice writes an application_id');
  });
});
