// منصة مقاولون — 0354: a block made from an advert's or a request's page remembers what it was made from (REPORT-BY-CONTENT).
//
// The owner, 5 Nov 2026: «المحظورون» shows the title of the content a block was made from where no name may be read,
// and reveals no name. These are the two columns M2b writes, held as the app login holding the blocker's account: both
// or neither, the four kinds and no other, a title of 1 to 200 characters, the grants, and who can read them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(6380 + n).padStart(8, '0');
const PHONES = [1, 2, 3].map(phone);
let db, app, a, b, c;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => etl(async () => {
  await db.query('DELETE FROM blocks WHERE blocker_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
});
/** As the app login, signed in as `who`, in one transaction of its own. */
async function as(who, sql, params = []) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
const blockAs = (who, other, kind, title) =>
  as(who, 'INSERT INTO blocks (blocker_id, blocked_id, via_kind, via_title) VALUES ($1, $2, $3, $4)', [who, other, kind, title]);

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const acc = async (p, n) => (await db.query('INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id', [p, n])).rows[0].id;
  a = await acc(PHONES[0], 'المحظِر'); b = await acc(PHONES[1], 'المعلن'); c = await acc(PHONES[2], 'آخر');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

describe('0354 a block made from an advert remembers its title', () => {
  test('the blocker writes both, and reads them back; a block by account carries neither', async () => {
    await blockAs(a, b, 'property', 'شقة للبيع في الياسمين');
    await as(a, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a, c]);
    const { rows } = await as(a, 'SELECT blocked_id, via_kind, via_title FROM blocks WHERE blocker_id = $1 ORDER BY via_kind NULLS LAST', [a]);
    assert.deepEqual(rows.map((r) => [r.blocked_id, r.via_kind, r.via_title]), [[b, 'property', 'شقة للبيع في الياسمين'], [c, null, null]]);
    await etl(() => db.query('DELETE FROM blocks WHERE blocker_id = $1', [a]));
  });

  test('both or neither; the four kinds and no other; a title of one to two hundred characters', async () => {
    const refused = async (kind, title, why) => {
      await assert.rejects(() => blockAs(a, b, kind, title), (e) => e.code === '23514', why);
    };
    await refused('property', null, 'a kind without a title');
    await refused(null, 'عنوان', 'a title without a kind');
    await refused('profile', 'عنوان', 'a kind that is none of the four');
    await refused('property', '', 'an empty title');
    await refused('property', 'ب'.repeat(201), 'a title past two hundred');
    for (const kind of ['property', 'listing', 'sponsoredAd', 'request']) {
      await blockAs(a, b, kind, 'ب'.repeat(200));
      await etl(() => db.query('DELETE FROM blocks WHERE blocker_id = $1', [a]));
    }
  });

  test('only the blocker reads them: the blocked account and anybody else see no row', async () => {
    await blockAs(a, b, 'request', 'ترميم واجهة');
    for (const who of [b, c]) {
      const { rows } = await as(who, 'SELECT via_title FROM blocks WHERE blocker_id = $1', [a]);
      assert.equal(rows.length, 0, 'another account read the title');
    }
    assert.equal((await as(a, 'SELECT via_title FROM blocks WHERE blocker_id = $1', [a])).rows[0].via_title, 'ترميم واجهة');
    await etl(() => db.query('DELETE FROM blocks WHERE blocker_id = $1', [a]));
  });

  test('the app login is granted INSERT and SELECT on the two columns and nothing more; no other role anything', async () => {
    const { rows } = await db.query(
      `SELECT grantee, privilege_type, column_name FROM information_schema.column_privileges
        WHERE table_name = 'blocks' AND column_name IN ('via_kind', 'via_title') AND grantee NOT IN ('mokawlon_owner', 'postgres')
        ORDER BY 1, 2, 3`);
    assert.deepEqual(rows.map((r) => `${r.grantee} ${r.privilege_type} ${r.column_name}`), [
      'mokawlon_app INSERT via_kind', 'mokawlon_app INSERT via_title', 'mokawlon_app SELECT via_kind', 'mokawlon_app SELECT via_title',
    ]);
    // Non-zero control: the same query sees the table's older grants, so an empty answer above would mean something.
    const { rows: [old] } = await db.query(
      `SELECT count(*)::int AS n FROM information_schema.column_privileges
        WHERE table_name = 'blocks' AND column_name = 'blocked_id' AND grantee = 'mokawlon_app'`);
    assert.ok(old.n > 0);
    // And no UPDATE for anybody but the owner: a block stands as it was made, its title with it.
    assert.equal((await db.query("SELECT has_column_privilege('mokawlon_app', 'blocks', 'via_title', 'UPDATE') AS v")).rows[0].v, false);
  });
});
