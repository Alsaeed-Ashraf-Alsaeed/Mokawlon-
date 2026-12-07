// منصة مقاولون — 0332: a read that can return no row is revoked, so a query against it fails instead of answering zero.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const urlOf = (role) => OWNER_URL.replace('mokawlon_owner', role);
// The thirteen, written out rather than read from the migration or from schema-audit's list.
const REVOKED = [
  ['mokawlon_ro', 'conversations'], ['mokawlon_ro', 'messages'], ['mokawlon_ro', 'ideabooks'],
  ['mokawlon_ro', 'ideabook_items'], ['mokawlon_ro', 'notifications'], ['mokawlon_ro', 'push_tokens'],
  ['mokawlon_ro', 'app_write_surface'], ['mokawlon_ro', 'complaint_counters'],
  ['mokawlon_app', 'app_write_surface'], ['mokawlon_app', 'complaint_counters'],
  ['mokawlon_app', 'moderators'], ['mokawlon_app', 'outbox'],
  ['mokawlon_worker', 'project_plans'],
];

let db;
before(async () => { db = new pg.Client({ connectionString: OWNER_URL }); await db.connect(); });
after(async () => { await db?.end(); });

describe('0332: a read that can return no row is revoked', () => {
  test('none of the three logins holds SELECT on any column of its tables', async () => {
    // Of any column: `app_hide_cols` gave analytics the six tables' columns back by name, so a
    // whole-table question would have read false before this file too.
    const held = [];
    for (const [role, t] of REVOKED) {
      const v = (await db.query('SELECT has_any_column_privilege($1, $2, $3) AS v', [role, t, 'SELECT'])).rows[0].v;
      if (v) held.push(`${role} ${t}`);
    }
    assert.deepEqual(held, []);
  });

  test('so each query is refused by the grant, where it answered zero', async () => {
    // Connected as each login, the way analytics, the API and the worker connect. The refusal is the
    // point of revoking rather than leaving the read in place: "permission denied" cannot be read as
    // "nobody has written to anybody".
    for (const role of ['mokawlon_ro', 'mokawlon_app', 'mokawlon_worker']) {
      const c = new pg.Client({ connectionString: urlOf(role) });
      await c.connect();
      try {
        assert.equal((await c.query('SELECT current_user AS u')).rows[0].u, role);
        for (const [, t] of REVOKED.filter(([r]) => r === role)) {
          await assert.rejects(() => c.query(`SELECT count(*) FROM ${t}`),
            (e) => e.code === '42501' && e.message === `permission denied for table ${t}`,
            `${role} still reads ${t}`);
        }
      } finally { await c.end(); }
    }
  });

  test('and the app keeps the reads its own rows come back through', async () => {
    // The six analytics lost are read by the app through policies keyed on the caller it is: nothing here takes
    // those away. (`project_plans`, which the worker lost here, was a seventh until 0544 took the app's read too,
    // with the payment plan: pathwalk D5b.)
    const lost = [];
    for (const t of ['conversations', 'messages', 'notifications', 'ideabooks', 'ideabook_items',
                     'push_tokens']) {
      const v = (await db.query("SELECT has_any_column_privilege('mokawlon_app', $1, 'SELECT') AS v", [t])).rows[0].v;
      if (!v) lost.push(t);
    }
    assert.deepEqual(lost, []);
  });
});
