// منصة مقاولون — 0373 (NOTIFY-ALL A + D): a project request and a verification request tell the
// moderators, and every public step of a complaint tells the parties it is not theirs — the respondent of
// each of the complainant's steps, both of a decision — through the seven doors that write the timeline,
// called as the clients call them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  complainant: '+966552183665', respondent: '+966552183666', modA: '+966552183667', modB: '+966552183668',
  customer: '+966552183669', contractor: '+966552183670', contractor2: '+966552183671',
};
const LOCAL = (p) => `0${p.slice(4)}`;
const ISO = (s) => `⁦${s}⁩`;
// 0523 (the owner's settled copy, 27 Nov 2026): a moderator's move is named for what it is, and a complainant's step tells the moderators.
const ASKED = { complainant: (c) => [`مطلوب إيضاح منك في الشكوى ${ISO(c)}`,
  'طلبنا منك إيضاحًا لاستكمال دراسة الشكوى. افتح الشكوى لقراءة الطلب وإرسال ردك، ومدة المعالجة متوقفة حتى نستلم ردك.'],
  respondent: (c) => [`طُلب إيضاح من مقدم الشكوى ${ISO(c)}`, 'حالة الشكوى الآن: بانتظار إيضاح من مقدم الشكوى، ولا يلزمك أي إجراء الآن.'] };
const STARTED = (c) => `بدأت معالجة الشكوى ${ISO(c)}`;
const DIGEST = {
  requests: 'مشاريع جديدة بانتظار المراجعة', verification: 'طلبات توثيق جديدة بانتظار المراجعة', complaints: 'شكاوى جديدة بانتظار المراجعة',
};
let db, id, modSession;
let seq = 0;

async function asEtl(fn) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await fn(); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await asEtl(async () => {
    const mine = "(SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1))";
    await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
    await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
    await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [Object.values(PH)]);
    await db.query('DELETE FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
  });
}
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await cleanup();
  id = {};
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [phone])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [id.modA, id.modB]);
  modSession = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id.modA])).rows[0].id;
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id.modA, modSession]);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [id.contractor, id.contractor2]);
});
after(async () => { if (db) await cleanup(); await db?.end(); });

/** Runs `sql` as `who` (null: no session, as the public complaint form files). */
async function as(who, sql, params = [], moderator = false) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', $2, true), set_config('app.session_id', $3, true)",
      [who ?? '', moderator ? 'moderator' : 'user', moderator ? modSession : '']);
    const out = (await db.query(sql, params)).rows;
    await db.query('COMMIT');
    return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
/** Every notice each fixture account holds, as [title, body], oldest first. */
async function inboxes() {
  const { rows } = await db.query(
    `SELECT a.phone, n.title, n.body, n.type::text, n.by_system, n.actor_id, n.target_type, n.target_id
       FROM notifications n JOIN accounts a ON a.id = n.account_id WHERE a.phone = ANY($1) ORDER BY n.id`, [Object.values(PH)]);
  const out = {};
  for (const [who, phone] of Object.entries(PH)) out[who] = rows.filter((r) => r.phone === phone);
  return out;
}
const titles = async () => Object.fromEntries(Object.entries(await inboxes()).map(([k, v]) => [k, v.map((r) => r.title)]));

async function file({ against = PH.respondent, by = null, from = PH.complainant } = {}) {
  const [row] = await as(by, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
      p_against_phone => $2)`, [LOCAL(from), against === null ? null : LOCAL(against)]);
  return row.case_number;
}
const decide = (c, status, action, note = 'تمت المراجعة.') =>
  as(id.modA, 'SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [c, status, action, note], true);
const respond = (c) => as(null, 'SELECT complaint_respond($1, $2, $3)', [c, LOCAL(PH.complainant), 'أرفقت التوضيح المطلوب.']);

describe('0373 every complaint step tells the parties it is not theirs (owner, 7 Nov: "both and every single action")', () => {
  test('CONTROL: the case names both accounts — the complainant by the phone it was filed from, the respondent by against_id', async () => {
    const c = await file();
    const { rows: [r] } = await db.query('SELECT complainant_phone, against_id FROM complaints WHERE case_number = $1', [c]);
    assert.deepEqual([r.complainant_phone, r.against_id], [PH.complainant, id.respondent]);
  });

  test('filed: the respondent is told with the case number isolated, each live moderator once; the complainant is not — a system notice with no actor and no target', async () => {
    await fresh();
    const c = await file();
    const box = await inboxes();
    assert.deepEqual(box.respondent.map((r) => [r.title, r.body]), [['قُدّمت شكوى بحقك', `سُجّلت الشكوى رقم ${ISO(c)} بحقك وهي قيد المراجعة.`]]);
    // No actor and no content target; since 0375 it opens its case (the case's id, `opens = 'complaint'`).
    const caseId = (await db.query('SELECT id FROM complaints WHERE case_number = $1', [c])).rows[0].id;
    assert.deepEqual(box.respondent.map((r) => [r.type, r.by_system, r.actor_id, r.target_type, r.target_id]), [['moderation', true, null, null, caseId]]);
    assert.deepEqual([box.complainant.length, box.modA.map((r) => r.title), box.modB.map((r) => r.title), box.customer.length],
      [0, [DIGEST.complaints], [DIGEST.complaints], 0]);
    // 0407, in the SAME run: what the case tells the person it is about is a moderation notice (it always shows); the doorbell that
    // tells the MODERATORS stays `system` — it is no decision about anybody, and its dedupe reads that type.
    assert.deepEqual([...box.modA, ...box.modB].map((r) => r.type), ['system', 'system'], 'the moderators\' doorbell changed type');
  });

  test('every later step: a reply, an attachment and a withdrawal tell the respondent; a decision tells both, each in their own words; an internal line nobody', async () => {
    await fresh();
    const c = await file();
    await fresh();
    await decide(c, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة العقد');
    await respond(c);
    await as(null, "SELECT complaint_attach($1, $2, 'العقد', 'image/jpeg', 1200)", [c, LOCAL(PH.complainant)]);
    await as(null, "SELECT complaint_evidence_complete($1, $2, 1, 1200, 'image/jpeg')", [c, LOCAL(PH.complainant)]);
    await as(null, "SELECT complaint_attach($1, $2, 'الفاتورة', 'image/jpeg', 900)", [c, LOCAL(PH.complainant)]);
    await as(null, "SELECT complaint_withdraw($1, $2, 'تمت التسوية')", [c, LOCAL(PH.complainant)]);
    const box = await inboxes();
    // 0523 (item 46): a request for a clarification is a request, not «صدر قرار».
    assert.deepEqual(box.complainant.map((r) => [r.title, r.body]), [ASKED.complainant(c)]);
    assert.deepEqual(box.respondent.map((r) => [r.title, r.body]), [
      ASKED.respondent(c),
      [`رد جديد على الشكوى ${ISO(c)}`, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى.'],
      [`مرفقات جديدة على الشكوى ${ISO(c)}`, 'أرفق مقدم الشكوى مستندًا جديدًا بالشكوى.'],
      [`سُحبت الشكوى ${ISO(c)}`, 'سحب مقدم الشكوى شكواه.'],
    ]);
    // 0523 (item 47): the complainant's reply, attachment and withdrawal tell the moderators who may decide the case. BOTH are told, the
    // moderator who asked included: a complainant's step has no actor (the API calls the doors as nobody), and nobody is tied to this case.
    // What the asker was never told is his own decision, which is the decision's side of this test and unchanged.
    const toModerators = [`رد على طلب الإيضاح في الشكوى ${ISO(c)}`, `مرفقات جديدة على الشكوى ${ISO(c)}`, `سُحبت الشكوى ${ISO(c)}`];
    assert.deepEqual([box.modA.map((r) => r.title), box.modB.map((r) => r.title)], [toModerators, toModerators]);
    assert.deepEqual([...box.modA, ...box.modB].map((r) => [r.type, r.by_system, r.actor_id, r.target_type, r.target_id]), Array(6).fill(['system', true, null, null, null]));
    // 0407: the decision told to both, and the respondent's reply, attachment and withdrawal, are all moderation notices.
    assert.deepEqual([...box.complainant, ...box.respondent].map((r) => r.type), Array(5).fill('moderation'));
    // A file landing once the case is closed is the register's own line (0278): public false, nobody told.
    const [{ v: landed }] = await as(null, "SELECT complaint_evidence_complete($1, $2, 2, 900, 'image/jpeg') AS v", [c, LOCAL(PH.complainant)]);
    const [{ pub }] = (await db.query('SELECT t.public AS pub FROM complaint_timeline t JOIN complaints k ON k.id = t.complaint_id WHERE k.case_number = $1 ORDER BY t.ordinal DESC LIMIT 1', [c])).rows;
    assert.deepEqual([landed, pub], ['completed', false], 'CONTROL: the late file wrote an internal line');
    assert.equal((await inboxes()).respondent.length, 4, 'an internal line told the respondent');
    assert.equal((await inboxes()).modA.length, 3, 'an internal line told a moderator');
  });

  test('an appeal tells the respondent and the moderators; a reply while the appeal is open is a reply, not a second appeal', async () => {
    await fresh();
    const c = await file();
    await decide(c, 'rejected', 'noViolationFound', 'لا مخالفة.');
    await fresh();
    await as(null, "SELECT complaint_appeal($1, $2, 'لم يُنظر في المرفقات')", [c, LOCAL(PH.complainant)]);
    await respond(c);
    const t = await titles();
    assert.deepEqual(t.respondent, [`تظلّم على قرار الشكوى ${ISO(c)}`, `رد جديد على الشكوى ${ISO(c)}`]);
    // 0523: the reply is told to the moderators too, after the appeal's own notice (a reply during an appeal is a plain reply). 0581: the
    // appeal is told by its number, no longer as the register's «شكاوى جديدة» digest.
    assert.deepEqual([t.modA, t.modB, t.complainant],
      [[`تظلم على الشكوى ${ISO(c)}`, `رد جديد على الشكوى ${ISO(c)}`], [`تظلم على الشكوى ${ISO(c)}`, `رد جديد على الشكوى ${ISO(c)}`], []]);
    assert.deepEqual((await inboxes()).respondent[0].body, 'قدّم مقدم الشكوى تظلمًا على القرار، وهو قيد النظر.');
    // 0407: the appeal and the reply tell the respondent as moderation notices; the moderators' notices (the appeal's, and since 0523
    // the reply's doorbell) stay `system`.
    const boxes = await inboxes();
    assert.deepEqual([boxes.respondent.map((r) => r.type), [...boxes.modA, ...boxes.modB].map((r) => r.type)],
      [['moderation', 'moderation'], ['system', 'system', 'system', 'system']]);
  });

  test('a decision on a case filed by a phone with no account, or against nobody, tells whoever is there; a moderator who decides their own case is not told', async () => {
    await fresh();
    const none = await file({ against: null });
    await decide(none, 'inReview', 'underStudy');
    let t = await titles();
    assert.deepEqual([t.complainant, t.respondent], [[STARTED(none)], []]);   // 0523: work starting is a start, not a decision
    await fresh();
    // Against modB, decided by modA: modB is told as the respondent; modA, the decider, of nothing.
    const onMod = await file({ against: PH.modB });
    await decide(onMod, 'inReview', 'underStudy');
    t = await titles();
    assert.deepEqual(t.modB.filter((x) => x !== DIGEST.complaints), ['قُدّمت شكوى بحقك', STARTED(onMod)]);
    assert.deepEqual(t.modA.filter((x) => x !== DIGEST.complaints), []);
  });

  test('a signed-in filer is not told of their own filing as the respondent, and a moderator who files is not sent the register digest', async () => {
    await fresh();
    await file({ against: PH.respondent, by: id.modB });
    let t = await titles();
    assert.deepEqual([t.modA, t.modB, t.respondent], [[DIGEST.complaints], [], ['قُدّمت شكوى بحقك']]);
    await fresh();
    await file({ against: PH.respondent, by: id.respondent });
    t = await titles();
    assert.deepEqual(t.respondent, [], 'the signed-in filer was told of their own filing');
    // Filed from a moderator's own phone, with no sign-in: that moderator is the complainant, not a reviewer of it.
    await fresh();
    await file({ from: PH.modA });
    t = await titles();
    assert.deepEqual([t.modA, t.modB], [[], [DIGEST.complaints]]);
    // Against the phone that filed it: the complainant is not told of it as its respondent.
    await fresh();
    await file({ against: PH.complainant });
    t = await titles();
    assert.deepEqual(t.complainant, []);
  });

  test('within the quarter hour a second filing or an appeal rides the moderators\' notice; the ETL\'s load tells nobody', async () => {
    await fresh();
    await file(); await file();
    assert.deepEqual((await titles()).modA, [DIGEST.complaints]);
    await db.query("UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = ANY($1)", [[id.modA, id.modB]]);
    await file();
    assert.deepEqual((await titles()).modA, [DIGEST.complaints, DIGEST.complaints]);
    await fresh();
    const c = (await db.query('SELECT id FROM complaints WHERE complainant_phone = $1 LIMIT 1', [PH.complainant])).rows[0].id;
    await asEtl(() => db.query(`INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public)
      SELECT $1, max(ordinal) + 1, 'inReview', 'none', 'platform', 'محمّل', true FROM complaint_timeline WHERE complaint_id = $1`, [c]));
    assert.deepEqual(Object.values(await titles()).flat(), []);
  });

  test('a deadlock decision (every moderator related) by the moderator who filed it: the respondent is told, the decider not', async () => {
    // Filed from modA's phone against modB's: both are related (complaint_conflict), so no other decider
    // exists and modA may decide — and is the complainant. LAST in this describe: from here modA is
    // related to every case naming modB's phone.
    // «Every moderator related» is a universal over every LIVE moderator, so this case owns that set, as 0130's
    // ownLiveSet and 0165's ownTheLiveSet do: whoever another file left live is retired first, then the set is checked
    // to be this file's two. A stranger left live (0175's test left two, found 13 Nov 2026) is a decider with no
    // connection to the case, and complaint_decide refuses `complaint_routed`.
    await db.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> ALL($1::uuid[])',
      [[id.modA, id.modB]]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderators WHERE revoked_at IS NULL')).rows[0].n, 2,
      'the live moderators are this file\'s two');
    await fresh();
    const c = await file({ from: PH.modA, against: PH.modB });
    await decide(c, 'inReview', 'underStudy');
    const t = await titles();
    assert.deepEqual(t.modB.filter((x) => x !== DIGEST.complaints), ['قُدّمت شكوى بحقك', STARTED(c)]);
    assert.deepEqual(t.modA, [], 'the deciding complainant was told of their own decision');
  });
});

describe('0373 a project request and a verification request tell the moderators', () => {
  const request = (by) => as(by, `INSERT INTO requests (customer_id, slug, details) VALUES (app_account_id(), $1,
    'مشروع تشطيب شقة كاملة في الرياض بمساحة مئة وعشرين مترًا') RETURNING id`, [`tell-r-${process.pid}-${++seq}`]);
  const upload = async (who) => (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
     VALUES ($1, 'verification_doc', $2, 'application/pdf', 2048, now()) RETURNING id`,
    [who, `verification/${who}/${crypto.randomUUID()}.pdf`])).rows[0].id;
  const submit = async (number, who = id.contractor) => (await as(who,
    "SELECT * FROM verification_submit('commercialRegistration', $1, $2)", [number, await upload(who)]))[0];

  test('a filed project: each live moderator once a quarter hour, the customer not; a moderator\'s own filing not to them', async () => {
    await fresh();
    await request(id.customer); await request(id.customer);
    let t = await titles();
    assert.deepEqual([t.modA, t.modB, t.customer], [[DIGEST.requests], [DIGEST.requests], []]);
    assert.match((await inboxes()).modA[0].body, /قائمة المشاريع/);
    await fresh();
    await request(id.modA);
    t = await titles();
    assert.deepEqual([t.modA, t.modB], [[], [DIGEST.requests]]);
    // A row that is not born pending (only the owner's connection can write one) waits for nobody.
    await fresh();
    await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2,
      'مشروع تشطيب شقة كاملة في الرياض بمساحة مئة وعشرين مترًا', 'open', now(), now())`, [id.customer, `tell-r-${process.pid}-${++seq}`]);
    assert.deepEqual(Object.values(await titles()).flat(), []);
  });

  test('a moderator putting a project back in the queue tells the others; an edit, which keeps the status, tells nobody', async () => {
    const [{ id: r }] = await request(id.customer);
    await db.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [r]);
    await fresh();
    await as(id.customer, "UPDATE requests SET details = 'مشروع تشطيب شقة كاملة في الرياض بمساحة مئة وخمسين مترًا' WHERE id = $1", [r]);
    assert.deepEqual(Object.values(await titles()).flat(), []);
    await as(id.modA, "UPDATE requests SET status = 'pending' WHERE id = $1", [r]);
    const t = await titles();
    // 0507: a return to the queue is told on its own, under its own title (it was the digest's).
    assert.deepEqual([t.modA, t.modB], [[], ['مشروع أُعيد إرساله للمراجعة']]);
  });

  test('a verification: the first submission and a resubmission tell; a malformed number, rejected at once, and a decision do not', async () => {
    await fresh();
    const first = await submit('1010101010');
    assert.equal(first.status, 'pending');
    assert.deepEqual((await titles()).modA, [DIGEST.verification]);
    assert.match((await inboxes()).modA[0].body, /قائمة التوثيق/);
    await fresh();
    const bad = await submit('123');
    assert.equal(bad.status, 'rejected');
    assert.deepEqual(Object.values(await titles()).flat(), [], 'a submission that never waits told the moderators');
    await submit('2020202020');
    assert.deepEqual((await titles()).modB, [DIGEST.verification], 'a resubmission did not');
    // A resubmission while the last one still waits: pending to pending, one more submission — told.
    await fresh();
    await submit('3030303030');
    assert.deepEqual((await titles()).modB, [DIGEST.verification], 'a resubmission while pending did not');
    await fresh();
    await db.query("UPDATE verification_requests SET last_scan_at = now() WHERE account_id = $1", [id.contractor]);
    assert.deepEqual(Object.values(await titles()).flat(), [], 'a mirror write told the moderators');
    assert.deepEqual((await titles()).contractor, []);
    // A FIRST submission with a malformed number is born rejected: it never waits, so tells nobody.
    const born = await submit('123', id.contractor2);
    assert.equal(born.status, 'rejected');
    assert.deepEqual(Object.values(await titles()).flat(), []);
  });
});
