// منصة مقاولون — 0237: a contractor publishes past work, from pictures they uploaded.
//
// What goes in this table is PUBLISHED — the `/ideas` gallery and the contractor page are
// built from it — so the four rules the door exists for are the four things tested here: the
// picture is a checked upload, the filter columns are copies of the account rather than the
// caller's choice, the cap holds, and removing a row lets its picture go.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const BUILDER = '+966552170072';
const CUSTOMER = '+966552170073';
const OTHER = '+966552170074';

let db, app, me, customer, other, riyadh, jeddah, trades;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[BUILDER, CUSTOMER, OTHER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id;
  me = await mk(BUILDER, 'رافع'); customer = await mk(CUSTOMER, 'زبون'); other = await mk(OTHER, 'آخر');
  for (const who of [me, other]) {
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who]);
  }
  // Two real cities and three real trades, read rather than invented: the door checks both
  // against the reference tables, so a made-up id would measure the wrong refusal.
  const cities = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 2')).rows;
  riyadh = cities[0].id; jeddah = cities[1].id;
  trades = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 7')).rows.map((r) => r.id);
  await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [riyadh, me]);
  await db.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, customer, other]]);
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, customer, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[BUILDER, CUSTOMER, OTHER]]);
  await db?.end(); await app?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** A picture that has been all the way through U1 and U2 (0233). */
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done', 'the fixture never finished, so this would measure nothing');
  return { id: s.id, url: done.url };
};
const add = (who, uploadIds, opts = {}) => asApp(who,
  'SELECT * FROM portfolio_add($1::uuid[], $2, $3, $4::smallint, $5::date, $6::bigint)',
  [uploadIds, opts.title ?? '', opts.note ?? '', opts.cityId ?? null, opts.completedOn ?? null,
   opts.projectValue ?? null]).then((r) => r.rows[0]);
const remove = (who, id) => asApp(who, 'SELECT portfolio_remove($1) AS o', [id]).then((r) => r.rows[0].o);
const mine = async (who) => (await db.query(
  'SELECT * FROM contractor_portfolio WHERE account_id = $1 ORDER BY ordinal', [who])).rows;

describe('0237 the portfolio', () => {
  test('a project lands as one row per picture, sharing the title, numbered in order', async () => {
    const a = await picture(me); const b = await picture(me);
    const out = await add(me, [a.id, b.id], { title: 'مجلس', note: 'تشطيب كامل', projectValue: 50000 });
    assert.deepEqual([out.outcome, out.added], ['added', 2]);
    const rows = await mine(me);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((r) => r.image_url), [a.url, b.url], 'the pictures, in the order they were sent');
    assert.deepEqual(rows.map((r) => r.ordinal), [1, 2]);
    assert.deepEqual(rows.map((r) => r.title), ['مجلس', 'مجلس']);
    assert.deepEqual(rows.map((r) => r.upload_id), [a.id, b.id], 'the row must remember which upload it came from');
    assert.equal(Number(rows[0].project_value), 50000);
    // The next project continues the numbering rather than starting again.
    const c = await picture(me);
    assert.equal((await add(me, [c.id], { title: 'مطبخ' })).added, 1);
    assert.deepEqual((await mine(me)).map((r) => r.ordinal), [1, 2, 3]);
  });

  test('the filter columns are copies of the ACCOUNT, not of what the caller sent', async () => {
    // The gallery is filtered by trade and city. A contractor who could choose them would be
    // filing their work under trades they do not have — the filters would be advertising.
    await db.query('DELETE FROM contractor_trades WHERE account_id = $1', [me]);
    for (const [n, t] of trades.slice(0, 3).entries()) {
      await db.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, $3, $4)',
        [me, t, n + 1, n === 0]);
    }
    const pic = await picture(me);
    await add(me, [pic.id], { title: 'حديقة' });
    const row = (await mine(me)).at(-1);
    assert.deepEqual(row.trade_ids, trades.slice(0, 3), 'the row carries trades the account does not have');
    assert.equal(row.city_id, riyadh, 'with no city given, the project is where the account is');

    // A city the caller names IS allowed — a project is somewhere, and that need not be home
    // — but it must be a real one.
    const away = await picture(me);
    assert.equal((await add(me, [away.id], { cityId: jeddah })).outcome, 'added');
    assert.equal((await mine(me)).at(-1).city_id, jeddah);
    const bogus = await picture(me);
    assert.equal((await add(me, [bogus.id], { cityId: 32767 })).outcome, 'unknown_city');

    // And the column holds five: a contractor with seven trades does not overflow it.
    await db.query('DELETE FROM contractor_trades WHERE account_id = $1', [me]);
    for (const [n, t] of trades.entries()) {
      await db.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, $3, $4)',
        [me, t, n + 1, n === 0]);
    }
    const seven = await picture(me);
    assert.equal((await add(me, [seven.id])).outcome, 'added');
    assert.equal((await mine(me)).at(-1).trade_ids.length, 5);
  });

  test('the picture must be a finished public image of the caller\'s own, and all of them before any', async () => {
    const theirs = await picture(other);
    const ok = await picture(me);
    const before = (await mine(me)).length;
    assert.equal((await add(me, [theirs.id])).outcome, 'unknown_photo', 'another account\'s picture');
    assert.equal((await add(me, ['01890a5d-ac96-774b-bcce-b30209a00999'])).outcome, 'unknown_photo');
    const unfinished = (await asApp(me, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
    assert.equal((await add(me, [unfinished.id])).outcome, 'unknown_photo');
    const doc = (await asApp(me, "SELECT * FROM upload_sign('verification_doc', 'application/pdf', 512)")).rows[0];
    assert.equal((await add(me, [doc.id])).outcome, 'unknown_photo');
    // ALL OR NOTHING: nine good pictures and one bad publishes a project that is not the one
    // somebody sent, so the good ones must not land either.
    assert.equal((await add(me, [ok.id, theirs.id])).outcome, 'unknown_photo');
    assert.equal((await mine(me)).length, before, 'part of a refused project was published');
    await assert.rejects(() => add(me, []), (e) => e.code === '22023');
    await assert.rejects(() => add(me, null), (e) => e.code === '22023');
  });

  test('a customer has no portfolio, and ten photographs is the most in one call', async () => {
    const pic = await picture(customer);
    assert.equal((await add(customer, [pic.id])).outcome, 'not_a_contractor');
    assert.equal((await mine(customer)).length, 0);
    // Eleven ids, refused by name before anything is checked or written.
    const many = Array.from({ length: 11 }, (_, i) => `01890a5d-ac96-774b-bcce-b30209a0${String(i).padStart(4, '0')}`);
    assert.equal((await add(me, many)).outcome, 'too_many_photos');
  });

  test('two hundred is the cap, and the two-hundred-and-first is refused by name', async () => {
    // Filled straight in as the owner: the point is the DOOR's refusal, and signing 200
    // uploads to reach it would measure the upload meter instead.
    await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
       SELECT $1, n, 'قديم', 'https://files.mokawlon.com/public/images/old-' || n || '.webp'
         FROM generate_series(1, 199) AS n`, [other]);
    const one = await picture(other); const two = await picture(other);
    assert.equal((await add(other, [one.id])).outcome, 'added', 'the two-hundredth is allowed');
    assert.equal((await add(other, [two.id])).outcome, 'too_many');
    assert.equal((await mine(other)).length, 200);
    // And the refusal did not spend the picture: it can still be used after room is made.
    assert.equal((await db.query('SELECT detached_at FROM uploads WHERE id = $1', [two.id])).rows[0].detached_at, null);
  });

  test('removing a row lets its picture go, and nobody else\'s row is theirs to remove', async () => {
    const pic = await picture(me);
    await add(me, [pic.id], { title: 'سور' });
    const row = (await mine(me)).at(-1);
    assert.equal(await remove(other, row.id), 'unknown', 'another account removed this one\'s work');
    assert.equal(await remove(me, '01890a5d-ac96-774b-bcce-b30209a00999'), 'unknown');
    assert.equal(await remove(me, row.id), 'removed');
    assert.equal(await remove(me, row.id), 'unknown', 'twice over one row is not an error');
    // THE PICTURE IS LET GO, so the worker removes the object an hour later (0235/0236) —
    // without this, deleting a project would leave its photographs served for ever.
    assert.ok((await db.query('SELECT detached_at FROM uploads WHERE id = $1', [pic.id])).rows[0].detached_at);
    await assert.rejects(() => remove(me, null), (e) => e.code === '22023');
  });

  test('the app writes none of it in a grant, and the declaration says so', async () => {
    for (const priv of ['INSERT', 'UPDATE', 'DELETE']) {
      assert.equal(
        (await db.query('SELECT has_table_privilege($1, $2, $3) AS v',
          ['mokawlon_app', 'contractor_portfolio', priv])).rows[0].v,
        false, `the app may still ${priv} contractor_portfolio`);
    }
    // Column grants are what a table-level question misses (0180's own lesson).
    assert.equal(
      (await db.query(`SELECT EXISTS (SELECT 1 FROM information_schema.column_privileges
                        WHERE grantee = 'mokawlon_app' AND table_name = 'contractor_portfolio'
                          AND privilege_type IN ('INSERT', 'UPDATE')) AS v`)).rows[0].v,
      false, 'a column-level write survived the revoke');
    // Reading is untouched: the gallery and the contractor page are built from these rows.
    assert.equal(
      (await db.query("SELECT has_table_privilege('mokawlon_app', 'contractor_portfolio', 'SELECT') AS v")).rows[0].v,
      true, 'the revoke took the read with it and every gallery would be empty');
    const decl = (await db.query(
      "SELECT ins, upd, del FROM app_write_surface WHERE table_name = 'contractor_portfolio'")).rows[0];
    assert.deepEqual([decl.ins, decl.upd, decl.del], [false, false, false]);
    // And the doors answer to the app alone.
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      for (const fn of ['portfolio_add(uuid[],text,text,smallint,date,bigint)', 'portfolio_remove(uuid)']) {
        assert.equal(
          (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, fn, 'EXECUTE'])).rows[0].v,
          may, `${role} EXECUTE on ${fn}`);
      }
    }
  });
});
