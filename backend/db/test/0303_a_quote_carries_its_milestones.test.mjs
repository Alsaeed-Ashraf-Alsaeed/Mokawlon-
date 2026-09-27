// منصة مقاولون — 0303: a quote carries its milestones (H5-1a). The contractor's own undecided quote,
// found by the project; the whole list replaced in order; nothing for anybody else, one answer;
// a hired quote frozen by name; the ceiling, a repeated key and a malformed list refused before a
// row moves; and the door the app's alone.
//
// A CORRECTION TO THE MIGRATION'S HEADER, which stays as applied because its sha is recorded: it says
// the app role's column grants lock `application_id`, so no INSERT could name a quote. They do not —
// the app role can insert a milestone directly (rev, H5-1a, measured) — and the write defence is
// `trg_proposed_stages_offer`, pinned in `as-the-app-role.test.mjs`. What was missing was a route.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { customer: '+966552160019', contractor: '+966552160020', rival: '+966552160021' };
let db, app, cityId;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, who === 'customer' ? 'سالم العتيبي' : `مقاول ${who}`])).rows[0].id;
    if (who !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows[0];
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const codeOf = async (run) => { try { await run(); return null; } catch (e) { return e.code; } };

/** An open project of the customer's with a quote of `status` from the contractor, and the rival's pending one unless [rival] is false. */
const project = async (status = 'pending', { rival = true } = {}) => {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
     VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'open', $3, now()) RETURNING id`,
    [id.customer, `stages-${process.pid}-${++seq}`, cityId])).rows[0].id;
  for (const [who, st] of [['contractor', status], ...(rival ? [['rival', 'pending']] : [])]) {
    await asEtl(
      `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
       VALUES ($1, $2, 'عرض', 1000, $3::application_status,
               CASE WHEN $3 IN ('approved', 'rejected') THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END)`,
      [p, id[who], st]);
  }
  return p;
};
const quoteOf = async (p, who = 'contractor') =>
  (await db.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [p, id[who]])).rows[0].id;
const stagesOf = async (p, who = 'contractor') => (await db.query(
  `SELECT ordinal, stage_key, title, amount::float8 AS amount, duration_days, note FROM proposed_stages
    WHERE application_id = $1 ORDER BY ordinal`, [await quoteOf(p, who)])).rows;
const put = (who, p, list) => asApp(who, 'SELECT outcome, stages FROM quote_stages_set($1, $2::jsonb)', [p, JSON.stringify(list)]);
const stage = (n, over = {}) => ({ stageKey: `s${n}`, title: `المرحلة ${n}`, amount: 1000 * n, durationDays: 5 * n, note: `بند ${n}`, ...over });

describe('0303 a quote carries its milestones', () => {
  test('the contractor\'s own undecided quote takes the milestones as sent, IN ORDER, with every field', async () => {
    const p = await project();
    assert.deepEqual(await put(id.contractor, p, [stage(2), stage(1, { note: '' })]), { outcome: 'set', stages: 2 });
    assert.deepEqual(await stagesOf(p), [
      { ordinal: 1, stage_key: 's2', title: 'المرحلة 2', amount: 2000, duration_days: 10, note: 'بند 2' },
      { ordinal: 2, stage_key: 's1', title: 'المرحلة 1', amount: 1000, duration_days: 5, note: '' },
    ]);
    // Only a key and a title are required: the numbers and the note fall to the columns' defaults.
    assert.equal((await put(id.contractor, p, [{ stageKey: 'k', title: 'الكل' }])).outcome, 'set');
    assert.deepEqual(await stagesOf(p), [{ ordinal: 1, stage_key: 'k', title: 'الكل', amount: 0, duration_days: 0, note: '' }]);
  });

  test('THE WHOLE LIST IS REPLACED: a second save is the list it sends, and an empty one is a lump-sum bid', async () => {
    const p = await project();
    await put(id.contractor, p, [stage(1), stage(2), stage(3)]);
    await put(id.contractor, p, [stage(3), stage(4)]);
    assert.deepEqual((await stagesOf(p)).map((s) => s.stage_key), ['s3', 's4']);
    assert.deepEqual(await put(id.contractor, p, []), { outcome: 'set', stages: 0 });
    assert.deepEqual(await stagesOf(p), []);
  });

  test('NOBODY ELSE\'S: the project\'s customer, a rival and a project that does not exist get one answer, and nothing moves', async () => {
    const p = await project();
    await put(id.contractor, p, [stage(1)]);
    const before = await stagesOf(p);
    for (const [label, who, where] of [['the customer', id.customer, p], ['a stranger to the project — no quote of theirs on it', id.rival, await project('pending', { rival: false })],
      ['a project that does not exist', id.contractor, '01890a5d-ac96-774b-bcce-b30209a0ffff']]) {
      assert.deepEqual(await put(who, where, [stage(9)]), { outcome: 'unknown', stages: 0 }, label);
    }
    assert.deepEqual(await stagesOf(p), before, 'somebody else changed the contractor\'s milestones');
    // The rival's own quote on the same project is the rival's: it changes theirs, never the contractor's.
    assert.equal((await put(id.rival, p, [stage(7)])).outcome, 'set');
    assert.deepEqual(await stagesOf(p), before);
    assert.deepEqual((await stagesOf(p, 'rival')).map((s) => s.stage_key), ['s7']);
  });

  test('A HIRED QUOTE\'S MILESTONES ARE WHAT WAS AGREED: approved is refused by name; withdrawn and rejected are not undecided', async () => {
    for (const [status, outcome] of [['approved', 'already_approved'], ['withdrawn', 'not_undecided'], ['rejected', 'not_undecided']]) {
      const p = await project(status);
      assert.deepEqual(await put(id.contractor, p, [stage(1)]), { outcome, stages: 0 }, status);
      assert.deepEqual(await stagesOf(p), [], `${status}: milestones were written`);
    }
  });

  test('the ceiling, a repeated key and a malformed list are refused before a row moves', async () => {
    const p = await project();
    await put(id.contractor, p, [stage(1)]);
    const before = await stagesOf(p);
    const thirteen = Array.from({ length: 13 }, (_, i) => stage(i + 1));
    assert.deepEqual(await put(id.contractor, p, thirteen), { outcome: 'too_many_stages', stages: 0 });
    assert.equal((await put(id.contractor, p, thirteen.slice(0, 12))).outcome, 'set', 'twelve is the ceiling, not eleven');
    await put(id.contractor, p, [stage(1)]);
    assert.deepEqual(await put(id.contractor, p, [stage(1), stage(1, { title: 'نفس المفتاح' })]), { outcome: 'duplicate_stage', stages: 0 });
    assert.deepEqual(await stagesOf(p), before);
    for (const [label, bad] of [['not a list', { stageKey: 'a', title: 'b' }], ['an entry with no title', [{ stageKey: 'a' }]],
      ['an entry that is text', ['مرحلة']], ['an amount written as text', [stage(1, { amount: '1000' })]], ['a key that is a number', [{ stageKey: 5, title: 'x' }]]]) {
      assert.equal(await codeOf(() => put(id.contractor, p, bad)), '22023', label);
    }
    assert.deepEqual(await stagesOf(p), before);
  });

  test('the door is the app\'s alone, runs as its owner with its path pinned, and a caller with no session is refused', async () => {
    const { rows: [g] } = await db.query(`SELECT has_function_privilege('mokawlon_app', 'quote_stages_set(uuid,jsonb)', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'quote_stages_set(uuid,jsonb)', 'EXECUTE') AS worker,
      has_function_privilege('mokawlon_ro', 'quote_stages_set(uuid,jsonb)', 'EXECUTE') AS ro,
      p.prosecdef AS definer, p.proconfig AS config FROM pg_proc p WHERE p.oid = 'quote_stages_set(uuid,jsonb)'::regprocedure`);
    assert.deepEqual(g, { app: true, worker: false, ro: false, definer: true, config: ['search_path=public'] });
    const p = await project();
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','guest',true)");
      assert.equal(await codeOf(() => app.query("SELECT quote_stages_set($1, '[]'::jsonb)", [p])), '42501');
    } finally { await app.query('ROLLBACK').catch(() => {}); }
  });
});
