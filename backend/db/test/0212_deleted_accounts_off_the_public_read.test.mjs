// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0212_deleted_accounts_off_the_public_read.sql`.
//
// THE ROLE IS THE LAYER, so every read here is made by the role itself, logged in
// as itself, with `current_user` asserted: the API's login anonymous and as another
// user, the worker, and analytics. For each hidden row there is a live one beside it
// that the same role, in the same context, CAN read — so a zero is a refusal and
// not a fixture that was never visible.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Written out, and declared in backend/etl/fixtures/known-numbers.txt.
const PHONES = ['+966552120001', '+966552120002', '+966552120003', '+966552120004',
  '+966552120005', '+966552120006', '+966552120007', '+966552120008', '+966552120009',
  '+966552120010'];

let db, app, worker, ro;
const login = (role) => new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', role) });
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  app = login('mokawlon_app'); worker = login('mokawlon_worker'); ro = login('mokawlon_ro');
  await app.connect(); await worker.connect(); await ro.connect();
  await fixtures();
});
after(async () => { await db?.end(); await app?.end(); await worker?.end(); await ro?.end(); });

let seq = 0;
const account = async (name) => {
  const i = seq++;
  return (await db.query(
    `INSERT INTO accounts (phone, name, slug, image_url, about_me) VALUES ($1, $2, $3, 'https://x/p.webp', 'نبذة')
     RETURNING id`, [PHONES[i], name, `acc-0212-${i}`])).rows[0].id;
};
const contractor = async (name) => {
  const id = await account(name);
  await db.query(`INSERT INTO contractor_profiles (account_id, contact_phone, website)
                  VALUES ($1, $2, 'https://deleted.example')`, [id, PHONES[seq - 1]]);
  return id;
};

/** Rows `sql` returns for `client` inside a context, with the login asserted. */
async function read(client, role, ctx, sql, params) {
  await client.query('BEGIN');
  try {
    const who = (await client.query('SELECT current_user AS u')).rows[0].u;
    assert.equal(who, role, `connected as ${who}, not ${role}`);
    await client.query(`SELECT set_config('app.role', $1, true), set_config('app.account_id', $2, true),
                               set_config('app.session_id', $3, true)`,
      [ctx.role ?? 'anon', ctx.account ?? '', ctx.session ?? '']);
    return (await client.query(sql, params)).rows;
  } finally { await client.query('ROLLBACK'); }
}

let live, deleted, suspended, stranger;
async function fixtures() {
  live = await contractor('مقاول حي');
  deleted = await contractor('مقاول محذوف');
  suspended = await contractor('مقاول موقوف');
  stranger = await account('زائر مسجل');
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [suspended]);
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id', $1, true)", [deleted]);
  await db.query('SELECT account_delete($1)', [deleted]);
  await db.query('COMMIT');
  assert.ok((await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [deleted])).rows[0].deleted_at,
    'CONTROL: the door ran');
  assert.equal((await db.query('SELECT contact_phone FROM contractor_profiles WHERE account_id = $1', [deleted]))
    .rows[0].contact_phone, PHONES[1], 'CONTROL: the kept number is there to leak');
}

// The worker holds no SELECT on either table, and analytics none that reaches
// `accounts` (its policy reads `engagement_parties`, which analytics may not): both
// are refusals before any policy, asserted as such below rather than as rows.
const READERS = [
  ['the API anonymous', () => app, 'mokawlon_app', {}],
  ['the API as another user', () => app, 'mokawlon_app', { role: 'user', account: () => stranger }],
  ['analytics', () => ro, 'mokawlon_ro', {}, { accounts: 'refused' }],
];

describe('a deleted or suspended contractor is not readable; a live one is', () => {
  for (const [label, client, role, ctx0, refused = {}] of READERS) {
    test(`${label}: contractor_profiles`, async () => {
      const ctx = { ...ctx0, account: typeof ctx0.account === 'function' ? ctx0.account() : ctx0.account };
      const rows = await read(client(), role, ctx,
        'SELECT account_id FROM contractor_profiles WHERE account_id = ANY($1)', [[live, deleted, suspended]]);
      assert.deepEqual(rows.map((r) => r.account_id), [live]);
    });
    test(`${label}: accounts`, async () => {
      const ctx = { ...ctx0, account: typeof ctx0.account === 'function' ? ctx0.account() : ctx0.account };
      if (refused.accounts) {
        await assert.rejects(() => read(client(), role, ctx, 'SELECT id FROM accounts WHERE id = $1', [live]),
          (e) => e.code === '42501');
        return;
      }
      const rows = await read(client(), role, ctx,
        'SELECT id FROM accounts WHERE id = ANY($1)', [[live, deleted, suspended]]);
      assert.deepEqual(rows.map((r) => r.id), [live]);
    });
  }

  test('the worker reads neither table at all', async () => {
    for (const t of ['contractor_profiles', 'accounts']) {
      await assert.rejects(() => read(worker, 'mokawlon_worker', { role: 'system' }, `SELECT 1 FROM ${t} LIMIT 1`, []),
        (e) => e.code === '42501', t);
    }
  });

  test('the suspended contractor still reads their own profile', async () => {
    const rows = await read(app, 'mokawlon_app', { role: 'user', account: suspended },
      'SELECT account_id FROM contractor_profiles WHERE account_id = $1', [suspended]);
    assert.equal(rows.length, 1);
  });

  test('a moderator reads the deleted contractor, with the kept number', async () => {
    const mod = await account('مشرف');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`,
      [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
    const rows = await read(app, 'mokawlon_app', { role: 'moderator', account: mod, session: s },
      'SELECT contact_phone FROM contractor_profiles WHERE account_id = $1', [deleted]);
    assert.deepEqual(rows, [{ contact_phone: PHONES[1] }]);
  });
});

describe('a deleted reviewer is no longer on a public page; a live one is', () => {
  let liveRater, deletedRater;
  before(async () => {
    liveRater = await account('عميل حي');
    deletedRater = await account('عميل محذوف');
    // Legacy reviews, loaded the way the ETL loads them.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    for (const r of [liveRater, deletedRater]) {
      await db.query(`INSERT INTO reviews (subject_id, rater_id, legacy, rate, body)
                      VALUES ($1, $2, true, 5, 'عمل ممتاز')`, [live, r]);
    }
    await db.query('COMMIT');
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id', $1, true)", [deletedRater]);
    await db.query('SELECT account_delete($1)', [deletedRater]);
    await db.query('COMMIT');
  });

  test('anonymous: the live author is readable, the deleted one is not, and both reviews stand', async () => {
    const rows = await read(app, 'mokawlon_app', {},
      'SELECT id FROM accounts WHERE id = ANY($1)', [[liveRater, deletedRater]]);
    assert.deepEqual(rows.map((r) => r.id), [liveRater]);
    const reviews = await read(app, 'mokawlon_app', {},
      'SELECT count(*)::int AS n FROM reviews WHERE rater_id = ANY($1)', [[liveRater, deletedRater]]);
    assert.equal(reviews[0].n, 2);
  });

  test('somebody in a conversation with the deleted person still reads the row the thread masks', async () => {
    const [lo, hi] = [stranger, deletedRater].sort();
    await db.query('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2)', [lo, hi]);
    const rows = await read(app, 'mokawlon_app', { role: 'user', account: stranger },
      'SELECT name_low, name_high FROM chat_threads WHERE party_low = $1 AND party_high = $2', [lo, hi]);
    assert.equal(rows.length, 1, 'CONTROL: the thread is there');
    assert.equal(lo === deletedRater ? rows[0].name_low : rows[0].name_high, '');
  });
});

describe("a moderator's lift tells only an account that is not deleted", () => {
  test('lifting a deleted account\'s suspension sends nothing, and still records the lift', async () => {
    const target = await account('موقوف ثم محذوف');
    await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [target]);
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [target]);
    const mod = await account('مشرف ثان');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`,
      [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
    await app.query('BEGIN');
    try {
      await app.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true),
                              set_config('app.session_id', $2, true)`, [mod, s]);
      await app.query(`SELECT account_unsuspend($1, 'انتهت المراجعة')`, [target]);
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.equal((await db.query(
      `SELECT count(*)::int AS n FROM account_moderation WHERE account_id = $1 AND action = 'unsuspend'`, [target]))
      .rows[0].n, 1, 'CONTROL: the lift ran');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = $1', [target]))
      .rows[0].n, 0);
  });
});
