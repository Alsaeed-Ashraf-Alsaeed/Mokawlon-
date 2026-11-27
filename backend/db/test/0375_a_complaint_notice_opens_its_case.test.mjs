// منصة مقاولون — 0375 (TAP GAP part 2): a complaint's notice opens its case, and the case door answers a party to it
// and nobody else, with the number, the role, the status in the caller's words and the dates — never a name, phone,
// detail or file (owner, 7 Nov: the respondent sees "The case's status only").
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { complainant: '+966552183677', respondent: '+966552183678', stranger: '+966552183679', both: '+966552183680', mod: '+966552183684' };
const LOCAL = (p) => `0${p.slice(4)}`;
const MIGRATION = readFileSync(new URL('../migrations/0375_a_complaint_notice_opens_its_case.sql', import.meta.url), 'utf8');
let db, app, id = {};

async function asEtl(fn) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await fn(); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const forget = () => asEtl(async () => {
  const mine = '(SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1))';
  await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
  await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [Object.values(PH)]);
  await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
});
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); await db.connect();
  app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') }); await app.connect();
  await forget();
  for (const [k, phone] of Object.entries(PH)) {
    id[k] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [phone])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id.mod]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id.mod])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id.mod, s.id, s.family_id]);
  id.modSession = s.id;
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); await app?.end(); } });

const file = async (from = PH.complainant, against = PH.respondent) => {
  const { rows: [r] } = await db.query(`SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
    p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
    p_against_phone => $2)`, [LOCAL(from), LOCAL(against)]);
  return (await db.query('SELECT id, case_number FROM complaints WHERE case_number = $1', [r.case_number])).rows[0];
};
/** The door as the app calls it: the app login, a user, the account named. */
async function caseAs(who, caseId) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const { rows, fields } = await app.query('SELECT * FROM complaint_case_for_me($1)', [caseId]);
    await app.query('COMMIT');
    return { rows, columns: fields.map((f) => f.name) };
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}

describe('0375 a complaint notice opens its case', () => {
  test('THE DISCLOSURE: the door\'s columns are the number, the role, the status and its label, and three dates — nothing else', async () => {
    const c = await file();
    const { columns } = await caseAs(id.respondent, c.id);
    assert.deepEqual(columns, ['case_number', 'role', 'status', 'status_label', 'registered_at', 'due_at', 'closed_at']);
    const { rows } = await db.query(`SELECT p.proname, pg_get_function_result(p.oid) AS result FROM pg_proc p WHERE p.proname = 'complaint_case_for_me'`);
    assert.doesNotMatch(rows[0].result, /name|phone|details|subject|email|national|evidence|reference|note/i);
  });

  test('a party gets the case in their own words; a stranger, nobody signed in, and an id that is no case get nothing', async () => {
    const c = await file();
    await db.query("UPDATE complaints SET status = 'awaitingComplainant' WHERE id = $1", [c.id]);
    const [mine] = (await caseAs(id.complainant, c.id)).rows;
    const [theirs] = (await caseAs(id.respondent, c.id)).rows;
    assert.deepEqual([mine.case_number, mine.role, mine.status, mine.status_label], [c.case_number, 'complainant', 'awaitingComplainant', 'بانتظار إيضاح منك']);
    assert.deepEqual([theirs.role, theirs.status_label], ['respondent', 'بانتظار إيضاح من مقدم الشكوى']);
    await db.query("UPDATE complaints SET status = 'withdrawn', closed_at = now() WHERE id = $1", [c.id]);
    assert.deepEqual([(await caseAs(id.complainant, c.id)).rows[0].status_label, (await caseAs(id.respondent, c.id)).rows[0].status_label],
      ['مسحوبة بطلبك', 'سحبها مقدم الشكوى']);
    assert.ok((await caseAs(id.respondent, c.id)).rows[0].closed_at, 'the closing date is not given');
    assert.deepEqual([(await caseAs(id.stranger, c.id)).rows, (await caseAs(null, c.id)).rows,
      (await caseAs(id.respondent, '01890a5d-ac96-774b-bcce-b30209a00999')).rows], [[], [], []]);
    // The complainant's account deleted: the phone is no longer a live party.
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [id.complainant]);
    assert.deepEqual((await caseAs(id.complainant, c.id)).rows, []);
    await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [id.complainant]);
  });

  test('a caller who filed against their own phone is the complainant', async () => {
    const c = await file(PH.both, PH.both);
    assert.equal((await caseAs(id.both, c.id)).rows[0].role, 'complainant');
  });

  test('who may call it: the app; not the worker, the read-only role, or anyone', async () => {
    const { rows: [g] } = await db.query(`SELECT has_function_privilege('mokawlon_app', 'complaint_case_for_me(uuid)', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'complaint_case_for_me(uuid)', 'EXECUTE') AS worker,
      has_function_privilege('mokawlon_ro', 'complaint_case_for_me(uuid)', 'EXECUTE') AS ro,
      has_function_privilege('public', 'complaint_case_for_me(uuid)', 'EXECUTE') AS anyone`);
    assert.deepEqual(g, { app: true, worker: false, ro: false, anyone: false });
  });

  test('every party notice opens its case — a filing, a decision to both, a withdrawal; the moderators\' digest keeps its queue', async () => {
    await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id).filter((v) => v !== id.modSession)]);
    const c = await file();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true), set_config('app.session_id', $2, true)", [id.mod, id.modSession]);
    await db.query("SELECT complaint_decide($1, 'inReview', 'underStudy', 'بدأنا')", [c.case_number]);
    await db.query('COMMIT');
    await db.query("SELECT complaint_withdraw($1, $2, 'تمت التسوية')", [c.case_number, LOCAL(PH.complainant)]);
    const at = async (who) => (await db.query('SELECT opens::text AS opens, target_id FROM notifications WHERE account_id = $1 ORDER BY id', [who])).rows
      .map((r) => [r.opens, r.target_id]);
    assert.deepEqual(await at(id.respondent), [['complaint', c.id], ['complaint', c.id], ['complaint', c.id]]);
    assert.deepEqual(await at(id.complainant), [['complaint', c.id]]);
    // The digest of the filing, and (0523) the doorbell of the complainant's withdrawal: both open the queue, with no case on them.
    assert.deepEqual(await at(id.mod), [['complaintQueue', null], ['complaintQueue', null]]);
  });

  test('the notices already written are given their case by the number in their isolate, only for a party to it', async () => {
    const people = Object.values(id).filter((v) => v !== id.modSession);
    await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [people]);
    const c = await file();
    await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [people]);
    const iso = `⁦${c.case_number}⁩`;
    const put = (who, title, body) => db.query(`INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', $2, $3, true)`, [who, title, body]);
    await put(id.respondent, 'قُدّمت شكوى بحقك', `سُجّلت الشكوى رقم ${iso} بحقك وهي قيد المراجعة.`);
    await put(id.complainant, `صدر قرار في الشكوى ${iso}`, 'حالة الشكوى الآن: قيد المعالجة.');
    await put(id.respondent, `سُحبت الشكوى ${iso}`, 'سحب مقدم الشكوى شكواه.');
    await put(id.stranger, `صدر قرار في الشكوى ${iso}`, 'حالة الشكوى الآن: قيد المعالجة.');
    await put(id.respondent, `صدر قرار في الشكوى ${c.case_number}`, 'بلا عزل.');
    await put(id.respondent, 'تنبيه آخر', `رقم ${iso}`);
    await db.query(MIGRATION.slice(MIGRATION.indexOf('-- The party notices already written')));
    const { rows } = await db.query(`SELECT a.phone, n.title, n.opens::text AS opens, n.target_id FROM notifications n JOIN accounts a ON a.id = n.account_id
      WHERE n.account_id = ANY($1) ORDER BY n.id`, [people]);
    assert.deepEqual(rows.map((r) => [r.phone === PH.stranger ? 'stranger' : 'party', r.opens, r.target_id]), [
      ['party', 'complaint', c.id], ['party', 'complaint', c.id], ['party', 'complaint', c.id],
      ['stranger', null, null], ['party', null, null], ['party', null, null],
    ]);
  });
});
