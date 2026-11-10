// منصة مقاولون — 0393 (NOTIFY-ALL A): a contractor, a project and a gallery photo saved to someone's favourites tell their
// owner, once per saver per thing, ever — through the writes the clients make (core's saves: direct inserts under the
// *_own policies; the idea book put as core's putIdeabook writes it).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Accounts the way the loader writes them: a legacy tag tells them apart, never a phone.
const TAG = 'q13-saved-tells-';
const KEYS = ['contractor', 'poster', 'saver', 'other', 'rival'];
let db, app, ids = {};
async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query(sql, params); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  await inEtl(`DELETE FROM ideabooks WHERE account_id IN (${mine})`, [`${TAG}%`]);
  await inEtl(`DELETE FROM requests WHERE customer_id IN (${mine})`, [`${TAG}%`]);
  await inEtl(`DELETE FROM contractor_portfolio WHERE account_id IN (${mine})`, [`${TAG}%`]);
  await inEtl(`DELETE FROM contractor_profiles WHERE account_id IN (${mine})`, [`${TAG}%`]);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  // As the loader writes them (app.role etl): an account of the app signs up with a number it can prove (trg_accounts_identity).
  await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
  for (const k of KEYS) {
    ids[k] = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, k])).rows[0].id;
  }
  await db.query('COMMIT');
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [ids.contractor, ids.rival]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
let n = 0;
const request = async (details = 'عظم فيلا بحي الملقا') => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at) VALUES ($1, $2, $3, 'open', now()) RETURNING id`,
  [ids.poster, `a-r-${process.pid}-${++n}`, details])).rows[0].id;
const photo = async (by = ids.contractor) => (await db.query(
  `INSERT INTO contractor_portfolio (account_id, ordinal, image_url) VALUES ($1, $2, $3) RETURNING id`,
  [by, 100 + ++n, `https://files.mokawlon.com/public/images/a-${process.pid}-${n}.webp`])).rows[0].id;
const book = async (who) => (await asApp(who, `INSERT INTO ideabooks (account_id, title) VALUES (app_account_id(), 'أفكاري') RETURNING id`)).rows[0].id;
// core's putIdeabook, for one new photo: the projection is the copy, the two ids are the links.
const putPhoto = (who, bookId, contractorId, portfolioId) => asApp(who, `INSERT INTO ideabook_items (book_id, ordinal, image_url, contractor_id, portfolio_id)
  VALUES ($1, $2, $5, $3, $4)`, [bookId, ++n % 59 + 1, contractorId, portfolioId, `https://files.mokawlon.com/public/images/v-${process.pid}-${n}.webp`]);
const save = (who, table, col, id) => asApp(who, `INSERT INTO ${table} (account_id, ${col}) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING`, [id]);
const unsave = (who, table, col, id) => asApp(who, `DELETE FROM ${table} WHERE account_id = app_account_id() AND ${col} = $1`, [id]);
const told = async (account, title, target) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND title = $2 AND ($3::uuid IS NULL OR target_id = $3) ORDER BY id`, [account, title, target ?? null])).rows;
const CONTRACTOR_T = 'أُضيف ملفك إلى المفضلة', PROJECT_T = 'أُضيف مشروعك إلى المفضلة', IDEA_T = 'حُفظت صورة من أعمالك';

describe('0393 a saved contractor tells the contractor, once', () => {
  test('the first save tells them, as the saver\'s doing, opening their own profile; saving again, unsaving, the notice deleted: nothing more; a second saver is told too', async () => {
    await save(ids.saver, 'saved_contractors', 'contractor_id', ids.contractor);
    assert.deepEqual(await told(ids.contractor, CONTRACTOR_T), [{ type: 'contactRequest', title: CONTRACTOR_T, body: 'حفظ أحد المستخدمين ملفك في المفضلة.',
      target_type: 'worker', target_id: ids.contractor, actor_id: ids.saver, by_system: false }]);
    await save(ids.saver, 'saved_contractors', 'contractor_id', ids.contractor);
    await unsave(ids.saver, 'saved_contractors', 'contractor_id', ids.contractor);
    await save(ids.saver, 'saved_contractors', 'contractor_id', ids.contractor);
    await db.query('DELETE FROM notifications WHERE account_id = $1 AND title = $2', [ids.contractor, CONTRACTOR_T]);
    await unsave(ids.saver, 'saved_contractors', 'contractor_id', ids.contractor);
    await save(ids.saver, 'saved_contractors', 'contractor_id', ids.contractor);
    assert.deepEqual(await told(ids.contractor, CONTRACTOR_T), [], 'the same saver told the contractor twice');
    await save(ids.other, 'saved_contractors', 'contractor_id', ids.contractor);
    assert.equal((await told(ids.contractor, CONTRACTOR_T)).length, 1, 'a second saver\'s first save told nobody');
  });

  test('a contractor cannot save themselves (a CHECK), a deleted contractor is told nothing, and the ETL\'s load tells nobody and records nothing', async () => {
    await assert.rejects(() => save(ids.rival, 'saved_contractors', 'contractor_id', ids.rival), (e) => e.code === '23514');
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.rival]);
    try { await save(ids.saver, 'saved_contractors', 'contractor_id', ids.rival); assert.deepEqual(await told(ids.rival, CONTRACTOR_T), []); }
    finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.rival]); }
    await inEtl('INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1, $2)', [ids.other, ids.rival]);
    assert.deepEqual(await told(ids.rival, CONTRACTOR_T), [], 'the ETL\'s load told the contractor');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM save_notices WHERE account_id = $1 AND target_id = $2', [ids.other, ids.rival])).rows[0].n, 0);
  });
});

describe('0393 a saved project tells its poster, once, and never who', () => {
  test('the first save by a contractor tells the poster: myWork\'s type, opening the project, the saver as actor (core withholds it); once, ever', async () => {
    const r = await request();
    await save(ids.rival, 'saved_requests', 'request_id', r);
    assert.deepEqual(await told(ids.poster, PROJECT_T, r), [{ type: 'requestUpdate', title: PROJECT_T, body: 'حفظ أحد المقاولين مشروع "عظم فيلا بحي الملقا" في المفضلة.',
      target_type: 'request', target_id: r, actor_id: ids.rival, by_system: false }]);
    await save(ids.rival, 'saved_requests', 'request_id', r);
    await unsave(ids.rival, 'saved_requests', 'request_id', r);
    await db.query('DELETE FROM notifications WHERE account_id = $1 AND target_id = $2', [ids.poster, r]);
    await save(ids.rival, 'saved_requests', 'request_id', r);
    assert.deepEqual(await told(ids.poster, PROJECT_T, r), [], 'the same contractor told the poster twice');
    await save(ids.contractor, 'saved_requests', 'request_id', r);
    assert.equal((await told(ids.poster, PROJECT_T, r)).length, 1, 'a second contractor\'s first save told nobody');
  });

  test('the project is quoted by its first forty characters; the poster saving their own project, and the ETL\'s load, tell nobody', async () => {
    const long = await request('م'.repeat(45));
    await save(ids.rival, 'saved_requests', 'request_id', long);
    assert.equal((await told(ids.poster, PROJECT_T, long))[0].body, `حفظ أحد المقاولين مشروع "${'م'.repeat(40)}…" في المفضلة.`);
    const mine = await request();
    await save(ids.poster, 'saved_requests', 'request_id', mine);
    assert.deepEqual(await told(ids.poster, PROJECT_T, mine), [], 'the poster was told of their own save');
    await inEtl('INSERT INTO saved_requests (account_id, request_id) VALUES ($1, $2)', [ids.other, mine]);
    assert.deepEqual(await told(ids.poster, PROJECT_T, mine), [], 'the ETL\'s load told the poster');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM save_notices WHERE account_id = $1 AND target_id = $2', [ids.other, mine])).rows[0].n, 0);
  });
});

describe('0393 a gallery photo in an idea book tells the contractor, once per photo', () => {
  test('the first put of a photo tells its contractor; the same photo in a second book, or put again, tells nothing; another photo, or another saver, does', async () => {
    const p1 = await photo(), p2 = await photo();
    const b1 = await book(ids.saver), b2 = await book(ids.saver);
    await putPhoto(ids.saver, b1, ids.contractor, p1);
    assert.deepEqual(await told(ids.contractor, IDEA_T), [{ type: 'contactRequest', title: IDEA_T, body: 'أضاف أحد المستخدمين إحدى صور أعمالك إلى أفكاره.',
      target_type: 'worker', target_id: ids.contractor, actor_id: ids.saver, by_system: false }]);
    await putPhoto(ids.saver, b2, ids.contractor, p1);
    await db.query('DELETE FROM ideabook_items WHERE book_id = $1', [b1]);
    await putPhoto(ids.saver, b1, ids.contractor, p1);
    assert.equal((await told(ids.contractor, IDEA_T)).length, 1, 'the same saver told the contractor twice of one photo');
    await putPhoto(ids.saver, b1, ids.contractor, p2);
    assert.equal((await told(ids.contractor, IDEA_T)).length, 2, 'a second photo told nobody');
    await putPhoto(ids.other, await book(ids.other), ids.contractor, p1);
    assert.equal((await told(ids.contractor, IDEA_T)).length, 3, 'a second saver\'s first put told nobody');
  });

  test('a photo with no live contractor or link, one\'s own photo, a deleted contractor, and the ETL\'s load tell nobody; the ETL records nothing', async () => {
    const before_ = (await told(ids.contractor, IDEA_T)).length;
    const bk = await book(ids.saver), p = await photo();
    await putPhoto(ids.saver, bk, null, p);
    await putPhoto(ids.saver, bk, ids.contractor, null);
    await putPhoto(ids.contractor, await book(ids.contractor), ids.contractor, await photo());
    assert.equal((await told(ids.contractor, IDEA_T)).length, before_, 'a nobody-to-tell put told the contractor');
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.rival]);
    try { await putPhoto(ids.saver, bk, ids.rival, await photo(ids.rival)); assert.deepEqual(await told(ids.rival, IDEA_T), []); }
    finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.rival]); }
    const etlPhoto = await photo();
    await inEtl(`INSERT INTO ideabook_items (book_id, ordinal, image_url, contractor_id, portfolio_id)
      VALUES ($1, 59, $4, $2, $3)`, [bk, ids.contractor, etlPhoto, `https://files.mokawlon.com/public/images/e-${process.pid}.webp`]);
    assert.equal((await told(ids.contractor, IDEA_T)).length, before_, 'the ETL\'s load told the contractor');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM idea_save_notices WHERE portfolio_id = $1', [etlPhoto])).rows[0].n, 0);
  });
});

describe('0393 the records are nobody\'s to read or write, and the triggers nobody\'s to call', () => {
  test('idea_save_notices and the two functions: no role the app uses may touch them', async () => {
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      const { rows: [g] } = await db.query(`SELECT has_table_privilege($1, 'idea_save_notices', 'SELECT') AS r, has_table_privilege($1, 'idea_save_notices', 'INSERT') AS w,
        has_function_privilege($1, 'trg_saved_person_or_project_tells_owner()', 'EXECUTE') AS x1,
        has_function_privilege($1, 'trg_idea_saved_tells_contractor()', 'EXECUTE') AS x2`, [role]);
      assert.deepEqual(g, { r: false, w: false, x1: false, x2: false }, role);
    }
    await assert.rejects(() => asApp(ids.saver, 'SELECT 1 FROM idea_save_notices'), (e) => e.code === '42501');
  });
});
