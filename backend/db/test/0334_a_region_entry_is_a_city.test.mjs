// منصة مقاولون — 0334: a region's own entry is a city, wherever a write names a city.
//
// The owner decided it on 22 October 2026: both apps' pickers offer each region's entry as its seat city, the old
// data holds it, and 254 of the 612 districts hang off those entries. Each write's own test holds that it takes one
// (core's writes in backend/api/test, portfolio_add in 0237's). This file holds the database's half by its
// catalogue, so a function written later that refuses a region entry is red here, whatever it is called: every
// function whose body reads `is_region` is one of those named below, each for a reason that is not a refusal.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

/** The functions that read `is_region`, and why, written out rather than read from the catalogue they are held to. */
const READERS = new Map([
  // A project announced in a region's entry reaches the contractors of the whole region (0264).
  ['request_review', 'widens a region entry to its region when it announces a project'],
]);

let db;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(async () => { await db?.end(); });

describe('0334 a region entry is a city', () => {
  test('no function in the database refuses a region entry: the ones that read is_region are the named readers', async () => {
    const { rows } = await db.query(
      `SELECT p.proname AS name, p.prosrc AS body
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosrc ~ 'is_region'`);
    const named = rows.map((r) => r.name).sort();
    // CONTROL: the catalogue was read, and the reader it must find is there.
    assert.ok(named.length > 0, 'no function reads is_region at all, so this reads nothing');
    assert.deepEqual(named, [...READERS.keys()].sort(), 'a function reads is_region that is not a named reader: is it a refusal?');
    for (const r of rows) {
      assert.doesNotMatch(r.body, /NOT\s+(\w+\.)?is_region|is_region\s*(=|IS)\s*(false|NOT\s+TRUE)/i, `${r.name} refuses a region entry`);
    }
  });

  test('portfolio_add takes a region entry: its city check reads only that the city exists', async () => {
    const { rows: [f] } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'portfolio_add'");
    assert.match(f.prosrc, /PERFORM 1 FROM cities WHERE id = p_city_id;/);
    // CONTROL: the check is still there, so an unknown city is still refused (0237's test calls it).
    assert.match(f.prosrc, /IF NOT FOUND THEN outcome := 'unknown_city'; RETURN; END IF;/);
  });

  test('its grants came back with the replace: the app executes it, and nobody else', async () => {
    const sig = 'portfolio_add(uuid[], text, text, smallint, date, bigint)';
    for (const [role, want] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      const { rows: [r] } = await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, sig, 'EXECUTE']);
      assert.equal(r.v, want, `${role} EXECUTE on ${sig}`);
    }
    const { rows: [pub] } = await db.query(
      `SELECT EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                       WHERE p.proname = 'portfolio_add' AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS v`);
    assert.equal(pub.v, false, 'PUBLIC can execute portfolio_add');
  });
});
