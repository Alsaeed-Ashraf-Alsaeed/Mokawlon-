// منصة مقاولون — 0569 (pathwalk F-sweep F03): «مكة المكرمة» and «الجوف» are named without the tatweel they were stored with.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   S     the catalogue, after every migration and the seed: no place is spelled with a tatweel, and both regions are there,
//         bare, each with its seat city.
//   U     the migration over a database seeded before it (the old spelling put back, in a transaction rolled back): the two
//         names lose the tatweel and nothing else moves (ids, regions, is_region, the folded name).
//         WRONG PICK: before it runs, the old spelling is what the rows hold.
//   SEED  the seed replayed after the migration adds no row and moves no id: it upserts on the bare name it now writes.
//   ORDER the seed replayed BEFORE the migration is refused on `cities_folded`, which is why the deploy migrates first.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, '..', 'migrations');
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_two_places_are_named_without_a_tatweel\.sql$/.test(f));
const SEED = join(HERE, '..', 'seeds', '0010_reference.sql');
const BARE = ['مكة المكرمة', 'الجوف'];
const OLD = ['مكـة المكرمة', 'الجـوف'];
let db;

/** The seed's statements without its own BEGIN and COMMIT, so a test can replay it inside a transaction it rolls back. */
function seedBody() {
  const text = readFileSync(SEED, 'utf8');
  const from = text.indexOf('\nBEGIN;\n');
  const to = text.lastIndexOf('\nCOMMIT;');
  assert.ok(from > 0 && to > from, 'CONTROL: the seed is one BEGIN … COMMIT');
  return text.slice(from + '\nBEGIN;\n'.length, to);
}

/** The rows the two places are, keyed by the bare name: what must not move. */
async function rowsOf() {
  const { rows } = await db.query(
    `SELECT replace(c.name_ar, '\u0640', '') AS k, c.id, c.name_ar, c.region_id, c.is_region, c.name_folded, r.name_ar AS region
       FROM cities c JOIN regions r ON r.id = c.region_id
      WHERE replace(c.name_ar, '\u0640', '') = ANY($1) ORDER BY 1`, [BARE]);
  return rows;
}
const counts = async () => (await db.query(
  `SELECT (SELECT count(*) FROM regions)::int AS regions, (SELECT count(*) FROM cities)::int AS cities,
          (SELECT count(*) FROM districts)::int AS districts, (SELECT count(*) FROM place_aliases)::int AS aliases`)).rows[0];

/** The old spelling put back on the two places, as a database seeded before 0569 holds them. */
async function stretch() {
  for (let i = 0; i < BARE.length; i++) {
    await db.query('UPDATE regions SET name_ar = $2 WHERE name_ar = $1', [BARE[i], OLD[i]]);
    await db.query('UPDATE cities SET name_ar = $2 WHERE name_ar = $1', [BARE[i], OLD[i]]);
  }
}

before(async () => {
  assert.ok(FILE, 'CONTROL: the migration file is there');
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(async () => { await db?.end(); });

describe('0569: two places are named without a tatweel', () => {
  test('S: no region, city or district is spelled with a tatweel, and both regions are there, bare, with their seat', async () => {
    const { rows } = await db.query(
      `SELECT 'region' AS t, name_ar FROM regions WHERE strpos(name_ar, '\u0640') > 0
       UNION ALL SELECT 'city', name_ar FROM cities WHERE strpos(name_ar, '\u0640') > 0
       UNION ALL SELECT 'district', name_ar FROM districts WHERE strpos(name_ar, '\u0640') > 0`);
    assert.deepEqual(rows, []);
    const c = await counts();
    assert.equal(c.regions, 13, 'CONTROL: the thirteen regions');
    const seats = await rowsOf();
    assert.deepEqual(seats.map((r) => [r.name_ar, r.region, r.is_region]), [['الجوف', 'الجوف', true], ['مكة المكرمة', 'مكة المكرمة', true]]);
  });

  test('U: over the old spelling the two names lose the tatweel and nothing else moves; SEED: replayed after it, the seed adds nothing', async () => {
    await db.query('BEGIN');
    try {
      await stretch();
      const before = await rowsOf();
      assert.deepEqual(before.map((r) => r.name_ar).sort(), [...OLD].sort(), 'WRONG PICK: the rows hold the old spelling before the migration');
      const n0 = await counts();
      await db.query(readFileSync(join(MIGRATIONS, FILE), 'utf8'));
      const after = await rowsOf();
      assert.deepEqual(after.map((r) => r.name_ar).sort(), [...BARE].sort());
      assert.deepEqual(after.map((r) => r.region).sort(), [...BARE].sort(), 'the regions are renamed with their seats');
      for (const k of ['k', 'id', 'region_id', 'is_region', 'name_folded']) {
        assert.deepEqual(after.map((r) => r[k]), before.map((r) => r[k]), `${k} moved`);
      }
      assert.deepEqual(await counts(), n0, 'the migration adds or removes no row');

      await db.query(seedBody());
      assert.deepEqual(await counts(), n0, 'the seed, replayed after the migration, adds a row');
      assert.deepEqual((await rowsOf()).map((r) => [r.id, r.name_ar]), after.map((r) => [r.id, r.name_ar]), 'the seed moved an id');
    } finally {
      await db.query('ROLLBACK');
    }
  });

  test('ORDER: the seed replayed BEFORE the migration is refused on cities_folded (so the deploy migrates first)', async () => {
    await db.query('BEGIN');
    try {
      await stretch();
      await assert.rejects(db.query(seedBody()), (e) => e.code === '23505' && e.constraint === 'cities_folded');
    } finally {
      await db.query('ROLLBACK');
    }
  });
});
