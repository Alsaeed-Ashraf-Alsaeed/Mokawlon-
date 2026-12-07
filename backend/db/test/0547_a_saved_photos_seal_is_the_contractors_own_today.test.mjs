// منصة مقاولون — 0547 (pathwalk, L4): a saved photograph's «موثق» seal is the contractor's own today, not the copy the client sent.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// `ideabook_contents.contractor_verified` is read from `contractor_directory`, as C7 draws the seal for the same photograph in
// the gallery: it follows a badge given or removed, draws nothing for a contractor deleted, suspended, the health check's canary
// or gone from the link, and ignores what `ideabook_items.contractor_verified` says, which stays stored as it was written.
// The accounts are tagged by `legacy_phone`, so no phone-shaped fixture is needed. They are NOT canaries: the directory
// leaves a canary out, so a canary contractor would show no seal whatever this view did.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p547-${process.pid}-`;
let db, app;
const id = {};
let book, empty;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  // V: verified. U: never verified. G: verified, and its link is cut (the account behind it gone, SET NULL).
  for (const who of ['saver', 'stranger', 'V', 'U', 'G']) {
    id[who] = (await etl(() => db.query('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id',
      [`${TAG}${who}`, `حساب ${who}`]))).rows[0].id;
  }
  for (const who of ['V', 'U', 'G']) await etl(() => db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]));
  await etl(() => db.query(`UPDATE accounts SET verification_status = 'verified', verified_at = now() WHERE id = ANY($1::uuid[])`, [[id.V, id.G]]));
  book = (await etl(() => db.query(`INSERT INTO ideabooks (account_id, title) VALUES ($1, 'مطبخي') RETURNING id`, [id.saver]))).rows[0].id;
  empty = (await etl(() => db.query(`INSERT INTO ideabooks (account_id, title) VALUES ($1, 'فارغ') RETURNING id`, [id.saver]))).rows[0].id;
  // What each copy SAYS is the opposite of the contractor's seal, so a view that reads the copy is told apart from one that reads the seal.
  const item = (ordinal, who, says) => etl(() => db.query(
    `INSERT INTO ideabook_items (book_id, ordinal, image_url, title, contractor_id, contractor_name, contractor_verified)
     VALUES ($1, $2, $3, 'عمل', $4, $5, $6)`,
    [book, ordinal, `https://files.example.invalid/0547/${process.pid}/${ordinal}.jpg`, who === null ? null : id[who], `مقاول ${who}`, says]));
  await item(1, 'V', false);
  await item(2, 'U', true);
  await item(3, 'G', true);
  await item(4, null, true);
  await etl(() => db.query('UPDATE ideabook_items SET contractor_id = NULL WHERE book_id = $1 AND ordinal = 3', [book]));
});

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`)); }
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); }
});

/** The seal of each photograph in the book, by ordinal, as the view serves it. */
const seals = async (book_ = book) => Object.fromEntries((await db.query(
  'SELECT ordinal, contractor_verified AS v FROM ideabook_contents WHERE book_id = $1 ORDER BY ordinal', [book_])).rows
  .map((r) => [r.ordinal, r.v]));
const set = (who, sql) => etl(() => db.query(`UPDATE accounts SET ${sql} WHERE id = $1`, [id[who]]));

describe('0547 a saved photograph\'s seal is the contractor\'s own today', () => {
  test('THE SEAL, not the copy: a verified contractor saved as unverified draws it, an unverified one saved as verified does not, and a cut link draws none', async () => {
    assert.deepEqual(await seals(), { 1: true, 2: false, 3: false, 4: false });
    // CONTROL: the copies say the opposite, so the answer above was not read from them.
    const said = (await db.query('SELECT ordinal, contractor_verified AS v FROM ideabook_items WHERE book_id = $1 ORDER BY ordinal', [book])).rows;
    assert.deepEqual(said.map((r) => [r.ordinal, r.v]), [[1, false], [2, true], [3, true], [4, true]]);
  });

  test('THE SAME AS THE GALLERY: each photograph draws what contractor_directory says of its contractor, as C7 does', async () => {
    const dir = Object.fromEntries((await db.query(
      `SELECT id, verification_status = 'verified' AS v FROM contractor_directory WHERE id = ANY($1::uuid[])`, [[id.V, id.U]])).rows
      .map((r) => [r.id, r.v]));
    const s = await seals();
    assert.deepEqual([s[1], s[2]], [dir[id.V], dir[id.U]]);
    assert.deepEqual([dir[id.V], dir[id.U]], [true, false], 'CONTROL: the two contractors disagree');
  });

  test('A BADGE REMOVED leaves every saved book at once, and one given reaches it: nothing in the book is written', async () => {
    const version = async () => (await db.query('SELECT string_agg(xmin::text, \',\' ORDER BY ordinal) AS v FROM ideabook_items WHERE book_id = $1', [book])).rows[0].v;
    const was = await version();
    await set('V', "verification_status = 'rejected'");
    try {
      assert.equal((await seals())[1], false, 'a removed badge still showed in the book');
      await set('U', "verification_status = 'verified', verified_at = now()");
      assert.equal((await seals())[2], true, 'a badge given did not reach the book');
      assert.equal(await version(), was, 'the book\'s rows were written: the seal is read, not copied');
    } finally {
      await set('V', "verification_status = 'verified'");
      await set('U', "verification_status = 'unverified', verified_at = NULL");
    }
    assert.deepEqual(await seals(), { 1: true, 2: false, 3: false, 4: false }, 'CONTROL: put back');
  });

  test('A CONTRACTOR NOT LISTED draws no seal, as the gallery shows none of theirs: suspended, deleted, the canary', async () => {
    for (const [why, on, off] of [
      ['suspended', "suspended_at = now(), suspended_until = now() + interval '3 days'", 'suspended_at = NULL, suspended_until = NULL'],
      ['deleted', 'deleted_at = now()', 'deleted_at = NULL'],
      ['the canary', 'is_canary = true', 'is_canary = false'],
    ]) {
      await set('V', on);
      try { assert.equal((await seals())[1], false, `a contractor ${why} still drew the seal`); }
      finally { await set('V', off); }
      assert.equal((await seals())[1], true, `CONTROL: ${why}, put back, draws it again`);
    }
  });

  test('A BOOK WITH NO PHOTOGRAPH has its one row and no seal on it, as before', async () => {
    const rows = (await db.query('SELECT ordinal, contractor_verified AS v FROM ideabook_contents WHERE book_id = $1', [empty])).rows;
    assert.deepEqual(rows, [{ ordinal: null, v: null }]);
  });

  test('THE SAVER reads it through N2\'s query as the app does, and nobody else reads the book at all (the view runs as its caller)', async () => {
    const as = async (who) => {
      await app.query('BEGIN');
      try {
        await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id[who]]);
        return (await app.query(
          `SELECT c.ordinal, c.contractor_verified AS v FROM ideabook_contents c
            WHERE c.book_id = $1 AND c.account_id = app_account_id() ORDER BY c.ordinal`, [book])).rows.map((r) => [r.ordinal, r.v]);
      } finally { await app.query('ROLLBACK'); }
    };
    assert.deepEqual(await as('saver'), [[1, true], [2, false], [3, false], [4, false]]);
    const peek = async () => {
      await app.query('BEGIN');
      try {
        await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id.stranger]);
        return (await app.query('SELECT count(*)::int AS n FROM ideabook_contents WHERE book_id = $1', [book])).rows[0].n;
      } finally { await app.query('ROLLBACK'); }
    };
    assert.equal(await peek(), 0, 'another account read the book');
  });

  test('THE VIEW keeps running as its caller and stays read-only to the app', async () => {
    const { rows } = await db.query(`SELECT reloptions FROM pg_class WHERE oid = 'ideabook_contents'::regclass`);
    assert.deepEqual(rows[0].reloptions, ['security_invoker=true']);
    const grants = (await db.query(
      `SELECT privilege_type AS p FROM information_schema.role_table_grants
        WHERE table_name = 'ideabook_contents' AND grantee = 'mokawlon_app' ORDER BY 1`)).rows.map((r) => r.p);
    assert.deepEqual(grants, ['SELECT']);
  });
});
