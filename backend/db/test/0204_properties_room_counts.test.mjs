// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0204_properties_room_counts.sql`: four room counts read
// from `specs` into typed columns, and the three things that can quietly go wrong
// when a generated column is added to a table this schema protects —
// `mokawlon-2f` measured all three before the migration was written:
//
//   P1  the new columns are granted to nobody, so the app cannot read them;
//   P2  replacing the view without its WITH clause drops security_invoker, and the
//       app's read then SUCCEEDS because the barrier fell;
//   P3  a stored value keeps the function that wrote it, so a replaced parser
//       leaves the table computed by two.
//
// Plus one measured while writing it: a BEFORE trigger sees a stored generated
// column as NULL in NEW, so the publish trigger would read every update to a
// property with a count as an owner's edit — approval included.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const TABLE = JSON.parse(readFileSync(join(HERE, 'spec-count-cases.json'), 'utf8'));

// REFUSES rather than defaulting. The other files here fall back to 55432, which
// is `mk-pg` — a container no live session has claimed; this one never touches it.
const OWNER_URL = process.env.DATABASE_URL;
if (!OWNER_URL) throw new Error('DATABASE_URL is required: this suite never guesses a database');

let owner, app, ro, riyadh;
before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
  ro = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro') });
  await owner.connect();
  await app.connect();
  await ro.connect();
  await owner.query('TRUNCATE accounts, legacy_slugs CASCADE');
  riyadh = (await owner.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(async () => {
  await owner?.end();
  await app?.end();
  await ro?.end();
});

const COUNTS = ['rooms', 'bedrooms', 'bathrooms', 'floors'];

/** A case's value as JSON text: the raw text where a JavaScript parser would change it. */
const jsonText = (c) => ('json' in c ? c.json : JSON.stringify(c.value));

let seq = 0;
async function account() {
  // Built at run time, so no nine-digit mobile appears in this file.
  return (await owner.query('INSERT INTO accounts (phone) VALUES ($1) RETURNING id',
    [`+96655620${String(++seq).padStart(3, '0')}`])).rows[0].id;
}

/** A licensed advertisement with its three photos, committed together (the photo floor is deferred). */
async function advert(specs) {
  const base = {
    owner_id: await account(), slug: `rc-${++seq}`, title: 'شقة للبيع بحي النرجس',
    property_type: 'apartment', offer_type: 'sale', offer_group: 'sale',
    city_id: riyadh.id, region_id: riyadh.region_id, price: 850000, area: 180,
    ad_license_number: 'AD-LICENCE-4496', ad_license_expiry: '2999-01-01',
    specs: JSON.stringify(specs),
  };
  const k = Object.keys(base);
  await owner.query('BEGIN');
  try {
    const id = (await owner.query(
      `INSERT INTO properties (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(base))).rows[0].id;
    await owner.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner.query('COMMIT');
    return id;
  } catch (e) { await owner.query('ROLLBACK'); throw e; }
}

const approve = (id) => owner.query(
  `UPDATE properties SET status='approved', reviewed_at=now(), expires_at = now() + interval '60 days'
    WHERE id=$1`, [id]);
const statusOf = async (id) => (await owner.query('SELECT status FROM properties WHERE id=$1', [id])).rows[0].status;

describe('spec_count reads a count the way the shared table says', () => {
  for (const c of TABLE.cases) {
    const label = 'absent' in c ? '(key absent)' : jsonText(c);
    test(`${label} → ${c.count} — ${c.why}`, async () => {
      const sql = 'absent' in c
        ? `SELECT spec_count('{}'::jsonb -> 'rooms') AS v`
        : 'SELECT spec_count($1::jsonb) AS v';
      const got = (await owner.query(sql, 'absent' in c ? [] : [jsonText(c)])).rows[0].v;
      assert.equal(got, c.count);
    });
  }

  test('and the same with the value written INTO the query, where the planner can fold it', async () => {
    // A parameter hides a constant from the planner, so the table above cannot see
    // a plan-time failure; this runs every case again as a literal. Measured, and
    // written down so nobody over-reads this test: a LANGUAGE sql version of the
    // same body ALSO passed it (the regex is simplified before the cast), so it is
    // not what keeps the function plpgsql — the P3 pin below is. It pins that no
    // literal input, today, can make the reading raise.
    for (const c of TABLE.cases) {
      if ('absent' in c) continue;
      const got = (await owner.query(`SELECT spec_count(${owner.escapeLiteral(jsonText(c))}::jsonb) AS v`)).rows[0].v;
      assert.equal(got, c.count, `as a literal: ${jsonText(c)}`);
    }
  });

  test('P3 — spec_count is the function 0204 wrote, and nothing replaced it in place', async () => {
    // WHY A HASH. A replaced parser leaves every existing row computed by the old
    // one (2f measured it), and no test here can see that: the suite builds from
    // empty, so every row it makes is computed by whatever function is current. The
    // stale-row check in `schema-audit` bites only on a database that already HAS
    // properties. So the function itself is pinned from the catalogue — the one
    // instrument that notices an in-place CREATE OR REPLACE in a later migration.
    //
    // IF THIS IS RED BECAUSE YOU CHANGED THE READING: a CREATE OR REPLACE does not
    // recompute the four stored columns. Write the change as a migration that also
    // rewrites them in the same transaction (drop and re-add the columns, or UPDATE
    // every row), update `spec-count-cases.json` so both boards follow, and only
    // then the hash below.
    const r = (await owner.query(`
      SELECT md5(p.prosrc) AS body, p.provolatile AS volatility, p.proparallel AS parallel,
             l.lanname AS lang, pg_get_function_result(p.oid) AS result, pg_get_function_arguments(p.oid) AS args
        FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
       WHERE p.proname = 'spec_count' AND p.pronamespace = 'public'::regnamespace`)).rows;
    assert.equal(r.length, 1, `expected exactly one spec_count, found ${r.length}`);
    assert.deepEqual(r[0], {
      body: '495f1045b5dcb47a493b41202ebfbbfc',
      volatility: 'i',     // IMMUTABLE — a generated column refuses anything else
      parallel: 's',
      lang: 'plpgsql',     // not sql: an inlined body can raise at plan time (0204)
      result: 'smallint',
      args: 'v jsonb',
    });
  });

  test('CONTROL — the table reaches every class it claims, on both sides', () => {
    const counted = TABLE.cases.filter((c) => c.count !== null);
    const refused = TABLE.cases.filter((c) => c.count === null);
    assert.ok(counted.length >= 10 && refused.length >= 20, `${counted.length} counted, ${refused.length} refused`);
    const kinds = new Set(TABLE.cases.map((c) => ('absent' in c ? 'absent'
      : 'json' in c ? 'raw' : Array.isArray(c.value) ? 'array'
      : c.value === null ? 'null' : typeof c.value)));
    for (const k of ['number', 'string', 'boolean', 'null', 'array', 'object', 'absent', 'raw']) {
      assert.ok(kinds.has(k), `no case of kind ${k}`);
    }
    const text = (c) => (typeof c.value === 'string' ? c.value : '');
    assert.ok(TABLE.cases.some((c) => /[٠-٩]/.test(text(c)) && c.count !== null), 'no counted Arabic-Indic digit');
    assert.ok(TABLE.cases.some((c) => /[۰-۹]/.test(text(c)) && c.count !== null), 'no counted Persian digit');
    assert.ok(TABLE.cases.some((c) => / /.test(text(c)) && c.count !== null), 'no trimmed no-break space');
    assert.ok(TABLE.cases.some((c) => / /.test(text(c)) && c.count === null), 'no untrimmed em space');
  });
});

describe('the four columns hold what spec_count says, row by row', () => {
  let ids;
  before(async () => {
    ids = [
      await advert({ rooms: '٣', bedrooms: 4, bathrooms: ' 2 ', floors: '0x10' }),
      await advert({ rooms: 2.5, bathrooms: '۴', floors: 1 }),
      await advert({}),
    ];
  });

  test('every stored count equals the function applied to the stored specs', async () => {
    const r = (await owner.query(`
      SELECT count(*)::int AS rows,
             count(*) FILTER (WHERE ${COUNTS.map((c) => `${c} IS DISTINCT FROM spec_count(specs -> '${c}')`).join(' OR ')})::int AS stale,
             ${COUNTS.map((c) => `count(${c})::int AS ${c}`).join(', ')}
        FROM properties WHERE id = ANY($1::uuid[])`, [ids])).rows[0];
    // CONTROL beside the result: three rows, and every column holds a value in at
    // least one of them — an equality over nulls alone would say nothing.
    assert.equal(r.rows, 3);
    for (const c of COUNTS) assert.ok(r[c] >= 1, `no row has a ${c} value`);
    assert.equal(r.stale, 0);
  });

  test('the values are the readings the table specifies', async () => {
    const byId = new Map((await owner.query(
      `SELECT id, ${COUNTS.join(', ')} FROM properties WHERE id = ANY($1::uuid[])`, [ids])).rows.map((r) => [r.id, r]));
    assert.deepEqual({ ...byId.get(ids[0]), id: undefined }, { id: undefined, rooms: 3, bedrooms: 4, bathrooms: 2, floors: null });
    assert.deepEqual({ ...byId.get(ids[1]), id: undefined }, { id: undefined, rooms: null, bedrooms: null, bathrooms: 4, floors: 1 });
    assert.deepEqual({ ...byId.get(ids[2]), id: undefined }, { id: undefined, rooms: null, bedrooms: null, bathrooms: null, floors: null });
  });

  test('an edit to specs recomputes them', async () => {
    await owner.query(`UPDATE properties SET specs = '{"rooms": "٥"}' WHERE id = $1`, [ids[2]]);
    const r = (await owner.query('SELECT rooms FROM properties WHERE id=$1', [ids[2]])).rows[0];
    assert.equal(r.rooms, 5);
  });
});

describe('the publish trigger does not read the counts as the owner\'s edit', () => {
  test('approving an advertisement that has counts leaves it approved', async () => {
    const id = await advert({ rooms: 3, bathrooms: 2 });
    assert.equal(await statusOf(id), 'pending');
    await approve(id);
    assert.equal(await statusOf(id), 'approved',
      'the approval was read as an edit — the generated columns are missing from the trigger\'s list');
  });

  test('pausing it and marking it reserved leave it approved too', async () => {
    const id = await advert({ rooms: 3 });
    await approve(id);
    await owner.query('UPDATE properties SET is_active = false WHERE id=$1', [id]);
    assert.equal(await statusOf(id), 'approved');
    await owner.query("UPDATE properties SET is_active = true, deal_status = 'reserved' WHERE id=$1", [id]);
    assert.equal(await statusOf(id), 'approved');
  });

  test('CONTROL — an edit to specs is still an edit, and goes back for review', async () => {
    const id = await advert({ rooms: 3 });
    await approve(id);
    await owner.query(`UPDATE properties SET specs = '{"rooms": 4}' WHERE id=$1`, [id]);
    assert.equal(await statusOf(id), 'pending');
  });
});

describe('who may read the counts, and through what', () => {
  test('P1 — granted column by column to the app and to analytics', async () => {
    const r = (await owner.query(`
      SELECT ${COUNTS.map((c) => `has_column_privilege('mokawlon_app', 'properties', '${c}', 'SELECT') AS app_${c},
             has_column_privilege('mokawlon_ro', 'properties', '${c}', 'SELECT') AS ro_${c}`).join(', ')},
             -- CONTROLS: a column each role is denied, so the function is seen to discriminate.
             has_column_privilege('mokawlon_app', 'properties', 'location_raw', 'SELECT') AS app_hidden,
             has_column_privilege('mokawlon_ro', 'properties', 'contact_phone', 'SELECT') AS ro_hidden,
             has_column_privilege('mokawlon_worker', 'properties', 'rooms', 'SELECT') AS worker_rooms`)).rows[0];
    for (const c of COUNTS) {
      assert.equal(r[`app_${c}`], true, `mokawlon_app cannot read ${c}`);
      assert.equal(r[`ro_${c}`], true, `mokawlon_ro cannot read ${c}`);
    }
    assert.equal(r.app_hidden, false);
    assert.equal(r.ro_hidden, false);
    assert.equal(r.worker_rooms, false, 'the worker reads nothing on this table, and was not meant to gain this');
  });

  test('P2 — properties_live is still security_invoker AFTER the replace', async () => {
    const r = (await owner.query(
      "SELECT reloptions FROM pg_class WHERE oid = 'public.properties_live'::regclass")).rows[0];
    assert.ok((r.reloptions ?? []).includes('security_invoker=true'),
      `properties_live lost security_invoker: ${JSON.stringify(r.reloptions)}`);
  });

  test('the app reads a live advertisement\'s counts through properties_live, as itself', async () => {
    // P2's other half: this read alone would ALSO pass if the barrier had fallen,
    // which is why the catalogue test above exists. And the login is derived by
    // replacing a name in a URL, so who is connected is asserted, not assumed.
    const id = await advert({ rooms: '٣', bathrooms: 2 });
    await approve(id);
    const r = (await app.query(
      `SELECT current_user AS who, ${COUNTS.join(', ')} FROM properties_live WHERE id = $1`, [id])).rows[0];
    assert.ok(r, 'the app could not see the live advertisement at all');
    assert.equal(r.who, 'mokawlon_app');
    assert.deepEqual({ rooms: r.rooms, bedrooms: r.bedrooms, bathrooms: r.bathrooms, floors: r.floors },
      { rooms: 3, bedrooms: null, bathrooms: 2, floors: null });
  });

  test('the counts are the last four columns of the view, where CREATE OR REPLACE may add them', async () => {
    const cols = (await owner.query(`
      SELECT attname FROM pg_attribute
       WHERE attrelid = 'public.properties_live'::regclass AND attnum > 0 AND NOT attisdropped
       ORDER BY attnum`)).rows.map((r) => r.attname);
    assert.deepEqual(cols.slice(-4), COUNTS);
    assert.equal(cols.length, 41, `properties_live has ${cols.length} columns; 37 before 0204`);
  });
});
