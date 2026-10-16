// منصة مقاولون — 0230: the key is the server's, and what was signed is what may be sent (U1, U2).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552170063';
const OTHER = '+966552170064';

let db, app, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[ME, OTHER]]);
  me = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'رافع', true) RETURNING id`, [ME])).rows[0].id;
  other = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'آخر', true) RETURNING id`, [OTHER])).rows[0].id;
  await db.query("DELETE FROM rate_limits WHERE scope = 'uploads' AND key = ANY($1)", [[me, other]]);
});
after(async () => {
  await db?.query("DELETE FROM rate_limits WHERE scope = 'uploads' AND key = ANY($1)", [[me, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[ME, OTHER]]);
  await db?.end(); await app?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
    if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const sign = (who, kind, type, bytes) =>
  asApp(who, 'SELECT * FROM upload_sign($1::upload_kind, $2, $3)', [kind, type, bytes]).then((r) => r.rows[0]);
const complete = (who, id, bytes, type, url = 'https://files.mokawlon.com/x') =>
  asApp(who, 'SELECT * FROM upload_complete($1, $2, $3, $4)', [id, bytes, type, url]).then((r) => r.rows[0]);

describe('0230 uploads', () => {
  test('the table is nobody\'s to touch, and the doors are the app\'s alone', async () => {
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        // Of any column where a column grant can carry the privilege; DELETE has no column form.
        const ask = priv === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
        assert.equal((await db.query(`SELECT ${ask}($1, $2, $3) AS v`, [role, 'uploads', priv])).rows[0].v,
          false, `${role} has ${priv} on uploads`);
      }
    }
    for (const fn of ['upload_sign(upload_kind,text,bigint,bigint,bigint)', 'upload_complete(uuid,bigint,text,text,bigint,bigint)', 'upload_completing(uuid)']) {
      const may = async (role) => (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, fn, 'EXECUTE'])).rows[0].v;
      assert.deepEqual([await may('mokawlon_app'), await may('mokawlon_worker'), await may('mokawlon_ro')], [true, false, false], fn);
    }
    await assert.rejects(() => asApp(me, 'SELECT count(*) FROM uploads'), (e) => e.code === '42501');
    await assert.rejects(() => asApp(null, "SELECT * FROM upload_sign('public_image','image/webp',1000)"), (e) => e.code === '42501');
  });

  test('the type decides the extension, a PDF is a document only, and eight megabytes is the ceiling', async () => {
    const key = async (kind, type) => (await sign(me, kind, type, 1000)).object_key;
    // A public image is SIGNED into the private prefix and only moved to `public/` once the
    // store's numbers have been checked (0233), so this is the key the client PUTs to.
    assert.match(await key('public_image', 'image/webp'), new RegExp(`^incoming/${me}/[0-9a-f-]{36}\\.webp$`));
    assert.match(await key('public_image', 'IMAGE/JPEG'), new RegExp(`^incoming/${me}/[0-9a-f-]{36}\\.jpg$`));
    assert.match(await key('verification_doc', 'application/pdf'), new RegExp(`^verification/${me}/[0-9a-f-]{36}\\.pdf$`));
    assert.match(await key('stage_evidence', 'image/png'), new RegExp(`^stages/${me}/[0-9a-f-]{36}\\.png$`));
    assert.match(await key('chat_image', 'image/webp'), new RegExp(`^chat/${me}/[0-9a-f-]{36}\\.webp$`));
    // A PDF anywhere but a verification document, and a type nobody serves.
    assert.equal((await sign(me, 'public_image', 'application/pdf', 1000)).outcome, 'unsupported_type');
    for (const t of ['image/gif', 'text/html', 'image/svg+xml', 'application/octet-stream']) {
      assert.equal((await sign(me, 'public_image', t, 1000)).outcome, 'unsupported_type', t);
    }
    assert.equal((await sign(me, 'public_image', 'image/webp', 8388609)).outcome, 'too_large');
    assert.equal((await sign(me, 'public_image', 'image/webp', 8388608)).outcome, 'signed');
    await assert.rejects(() => sign(me, 'public_image', null, 10), (e) => e.code === '22023');
  });

  test('what was signed is what may be sent, and a completed upload answers the same twice', async () => {
    const s = await sign(me, 'public_image', 'image/webp', 4096);
    assert.equal(s.outcome, 'signed');
    // The store reported something else: refused, and nothing recorded.
    assert.equal((await complete(me, s.id, 9000, 'image/webp')).outcome, 'mismatch');
    assert.equal((await complete(me, s.id, 4096, 'image/png')).outcome, 'mismatch');
    assert.equal(await one('SELECT completed_at IS NULL AS v FROM uploads WHERE id = $1', [s.id]), true);
    const done = await complete(me, s.id, 4096, 'image/webp', 'https://files.mokawlon.com/public/images/x.webp');
    assert.deepEqual([done.outcome, done.url], ['done', 'https://files.mokawlon.com/public/images/x.webp']);
    // Again: the same answer, and the row is not written twice.
    const again = await complete(me, s.id, 4096, 'image/webp', 'https://files.mokawlon.com/other');
    assert.deepEqual([again.outcome, again.url], ['done', 'https://files.mokawlon.com/public/images/x.webp']);
    // ONE ARGUMENT SHORT IS NOT A COMPLETION. A public image completes with the address it
    // is served at, and a caller that left it out meant to pass one — the suite's NULL probe
    // caught this writing the row with no address, which is the class it exists for.
    const bare = await sign(me, 'public_image', 'image/webp', 512);
    await assert.rejects(() => complete(me, bare.id, 512, 'image/webp', null), (e) => e.code === '22023');
    assert.equal(await one('SELECT completed_at IS NULL AS v FROM uploads WHERE id = $1', [bare.id]), true);
    // A private kind keeps no public address, and needs none.
    const doc = await sign(me, 'verification_doc', 'application/pdf', 2048);
    const docDone = await complete(me, doc.id, 2048, 'application/pdf', null);
    assert.deepEqual([docDone.outcome, docDone.url], ['done', null]);
  });

  test('an upload id is not a way into another account: neither its key nor its completion', async () => {
    const s = await sign(me, 'public_image', 'image/webp', 100);
    assert.equal((await asApp(other, 'SELECT * FROM upload_completing($1)', [s.id])).rows[0].outcome, 'unknown');
    assert.equal((await complete(other, s.id, 100, 'image/webp')).outcome, 'unknown');
    // And the owner's own key is there.
    assert.equal((await asApp(me, 'SELECT * FROM upload_completing($1)', [s.id])).rows[0].object_key, s.object_key);
    assert.equal((await complete(me, '01890a5d-ac96-774b-bcce-b30209a00999', 1, 'image/webp')).outcome, 'unknown');
  });

  test('a hundred signatures a day, and the hundred-and-first is refused', async () => {
    await db.query("DELETE FROM rate_limits WHERE scope = 'uploads' AND key = $1", [other]);
    await db.query(`INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
      VALUES ('uploads', $1, now(), 0, (now() AT TIME ZONE 'Asia/Riyadh')::date, 99, now())`, [other]);
    assert.equal((await sign(other, 'public_image', 'image/webp', 100)).outcome, 'signed');
    assert.equal((await sign(other, 'public_image', 'image/webp', 100)).outcome, 'daily_limit');
  });
});

async function one(sql, params) {
  return (await db.query(sql, params)).rows[0]?.v;
}
