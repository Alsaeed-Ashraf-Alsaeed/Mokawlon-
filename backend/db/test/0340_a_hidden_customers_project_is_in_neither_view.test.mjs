// منصة مقاولون — 0340: a project whose customer is deleted or suspended (`owner_visible` false) is in neither project
// view, whoever reads it: the views state the public set's third condition themselves, rather than leave it to row
// security, whose own and moderator arms admit such a project to a caller (the W-8b/W-8c review's N1; the W-8d review's
// F2 moved it from each reader into the views).
//
// The readers' half (D1's two tabs, D2 and D8 leaving out such a project, asked by its own customer and by an elevated
// moderator) is held over HTTP in backend/api/test/project-board-hidden.db.test.ts. This file holds the views': still
// `security_invoker`, 0318's columns in 0318's order with nothing appended, the flag read from the project and obeyed
// with no row security in the way, and each login that may read a view still able to, now that its WHERE reads
// `requests.owner_visible`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const VIEWS = ['request_board', 'request_shown'];
let db;
before(async () => { db = new pg.Client({ connectionString: OWNER_URL }); await db.connect(); });
after(async () => { await db?.end(); });

const columnsOf = async (view) => (await db.query(
  'SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum',
  [view])).rows.map((r) => r.attname);

describe('0340 a hidden customer\'s project is in neither view', () => {
  test('both still security_invoker: CREATE OR REPLACE VIEW does not keep a view\'s options, so the migration states it', async () => {
    for (const v of VIEWS) {
      const { rows: [r] } = await db.query('SELECT reloptions FROM pg_class WHERE oid = $1::regclass', [v]);
      assert.deepEqual(r.reloptions, ['security_invoker=true'], v);
    }
  });

  test('0318\'s columns, in order, and nothing appended', async () => {
    const BOARD = ['id', 'slug', 'details', 'city_id', 'region_id', 'district_id', 'project_type_key', 'contract_scope',
      'budget_min', 'budget_max', 'is_urgent', 'specs', 'applications_count', 'published_at', 'search', 'customer_id',
      'views', 'services_unmapped'];
    assert.deepEqual(await columnsOf('request_board'), [...BOARD, 'poster_first_name']);
    assert.deepEqual(await columnsOf('request_shown'), [...BOARD, 'status', 'poster_first_name']);
  });

  test('each login that holds SELECT on a view reads it, its WHERE reading requests.owner_visible', async () => {
    // Every login but the owner and a superuser, read from pg_roles, so a login added later and granted a view is read
    // too (the W-8d review's F3); the three logins that exist today are the control.
    const { rows: logins } = await db.query(
      "SELECT rolname FROM pg_roles WHERE rolcanlogin AND NOT rolsuper AND rolname <> current_user ORDER BY 1");
    const names = logins.map((r) => r.rolname);
    for (const want of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      assert.ok(names.includes(want), `CONTROL: ${want} is a login pg_roles answers (${names.join(', ')})`);
    }
    const holders = [];
    for (const role of names) {
      for (const v of VIEWS) {
        const { rows: [p] } = await db.query('SELECT has_table_privilege($1, $2, \'SELECT\') AS ok', [role, v]);
        if (!p.ok) continue;
        holders.push(`${role}:${v}`);
        const c = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', role) });
        await c.connect();
        try {
          assert.equal((await c.query('SELECT current_user AS u')).rows[0].u, role);
          await c.query(`SELECT count(*) FROM ${v}`);
        } finally { await c.end(); }
      }
    }
    // CONTROL, read from the grants: 0317 gave both views to the app and the reporting login.
    for (const want of ['mokawlon_app:request_board', 'mokawlon_app:request_shown', 'mokawlon_ro:request_board', 'mokawlon_ro:request_shown']) {
      assert.ok(holders.includes(want), `CONTROL: ${want} holds SELECT (${holders.join(', ')})`);
    }
  });

  test('the view obeys the project\'s own flag: one project of each, read as the owner (no row security)', async () => {
    // As the loader, which alone may write an account by a legacy number (no phone to prove).
    const asEtl = async (work) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role', 'etl', true)");
        const out = await work();
        await db.query('COMMIT');
        return out;
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    const tag = '0340-test-';
    const forget = () => asEtl(() => db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${tag}%`]));
    await forget();
    try {
      const ids = await asEtl(async () => {
        const customer = (await db.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'عميل', false) RETURNING id",
          [tag + 'customer'])).rows[0].id;
        const made = [];
        for (const [k, visible] of [['shown', true], ['hidden', false]]) {
          const id = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
            VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [customer, `${tag}${k}-${Date.now()}`])).rows[0].id;
          await db.query('UPDATE requests SET owner_visible = $2 WHERE id = $1', [id, visible]);
          made.push(id);
        }
        return made;
      });
      // CONTROL: the owner reads `requests` past row security, so both projects are there to be left out.
      const { rows: both } = await db.query('SELECT id, owner_visible FROM requests WHERE id = ANY($1) ORDER BY owner_visible DESC', [ids]);
      assert.deepEqual(both.map((r) => [r.id, r.owner_visible]), [[ids[0], true], [ids[1], false]]);
      for (const v of VIEWS) {
        const { rows } = await db.query(`SELECT id FROM ${v} WHERE id = ANY($1)`, [ids]);
        assert.deepEqual(rows.map((r) => r.id), [ids[0]], `${v}: the hidden project is in it, or the shown one is not`);
      }
    } finally { await forget(); }
  });
});
