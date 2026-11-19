// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0490_the_board_filters_by_one_types_own_questions.sql`: the readers a spec filter is built
// from, case by case from the two tables G5's own code also runs (api/test/spec-filter-cases.test.ts), and the map
// function's refusal of a spec it was not built to read. What the filters match over real adverts, through the
// routes, is `api/test/properties-spec-filter.db.test.ts`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const NUMBERS = JSON.parse(readFileSync(join(HERE, 'spec-number-cases.json'), 'utf8'));
const CHOICES = JSON.parse(readFileSync(join(HERE, 'spec-choices-cases.json'), 'utf8'));

/** A case's value as JSON text: the raw text where a JavaScript parser would change it. */
const jsonText = (c) => ('json' in c ? c.json : JSON.stringify(c.value));
/** A choices case's value: the one-element list a `repeat` builds, or the value as written. */
const choicesValue = (c) => ('repeat' in c ? ['أخرى: ' + c.repeat.text.repeat(c.repeat.times)] : c.value);

let owner, app;
before(async () => {
  owner = new pg.Client({ connectionString: databaseUrl() });
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  await owner.connect();
  await app.connect();
  const who = (await app.query('SELECT current_user')).rows[0].current_user;
  assert.equal(who, 'mokawlon_app', 'the readers are certified as the role the board runs as');
});
after(async () => { await owner?.end(); await app?.end(); });

describe('spec_number reads a number exactly as the page publishes one', () => {
  test('every case of the shared table, as the app role', async () => {
    assert.ok(NUMBERS.cases.length >= 40, `only ${NUMBERS.cases.length} cases were read`);
    const wrong = [];
    for (const c of NUMBERS.cases) {
      const { rows: [r] } = await app.query('SELECT spec_number($1::jsonb)::text AS n', [jsonText(c)]);
      const got = r.n === null ? null : Number(r.n);
      if (got !== c.number) wrong.push(`${jsonText(c)} read ${r.n}, the table says ${c.number}: ${c.why}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('and with each value written INTO the query, where the planner can fold it', async () => {
    // A parameter hides a constant from the planner; a literal does not, and a CASE arm folded at plan time could
    // raise (a string cast to numeric). Pinned as 0204 pins spec_count: no literal input can make the reading raise.
    const wrong = [];
    for (const c of NUMBERS.cases) {
      const { rows: [r] } = await app.query(`SELECT spec_number(${app.escapeLiteral(jsonText(c))}::jsonb)::text AS n`);
      const got = r.n === null ? null : Number(r.n);
      if (got !== c.number) wrong.push(`as a literal: ${jsonText(c)} read ${r.n}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('it is IMMUTABLE and inlined: a filter costs an expression per row, not a function call', async () => {
    const { rows: [f] } = await owner.query(
      `SELECT provolatile, proparallel, (SELECT lanname FROM pg_language l WHERE l.oid = prolang) AS lang, prosecdef
         FROM pg_proc WHERE oid = 'spec_number(jsonb)'::regprocedure`);
    assert.deepEqual({ ...f }, { provolatile: 'i', proparallel: 's', lang: 'sql', prosecdef: false });
    // INLINED, read from the plan: a SQL function the planner inlines leaves no call to itself in the output.
    const { rows } = await owner.query(
      `EXPLAIN (VERBOSE, COSTS OFF) SELECT spec_number(specs -> 'streetWidth') FROM properties`);
    const plan = rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.ok(!/spec_number/.test(plan), `spec_number was called, not inlined:\n${plan}`);
    assert.match(plan, /jsonb_typeof/, 'CONTROL: the plan shows the inlined body');
  });
});

describe('spec_choices_published says when a multiChoice answer is on the page', () => {
  test('every case of the shared table, as the app role', async () => {
    assert.ok(CHOICES.cases.length >= 30, `only ${CHOICES.cases.length} cases were read`);
    const wrong = [];
    for (const c of CHOICES.cases) {
      const { rows: [r] } = await app.query('SELECT spec_choices_published($1::jsonb, $2::text[]) AS ok',
        [JSON.stringify(choicesValue(c)), CHOICES.options]);
      if (r.ok !== c.published) wrong.push(`${JSON.stringify(choicesValue(c))} read ${r.ok}: ${c.why}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('and with each value written INTO the query', async () => {
    const wrong = [];
    for (const c of CHOICES.cases) {
      const v = app.escapeLiteral(JSON.stringify(choicesValue(c)));
      const { rows: [r] } = await app.query(`SELECT spec_choices_published(${v}::jsonb, $1::text[]) AS ok`,
        [CHOICES.options]);
      if (r.ok !== c.published) wrong.push(`as a literal: ${JSON.stringify(choicesValue(c))} read ${r.ok}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('with no options it publishes nothing, rather than admitting every element', async () => {
    // `x = ANY(NULL)` is NULL, and a NOT EXISTS over NULLs would let any list through.
    const { rows: [r] } = await app.query(`SELECT spec_choices_published('["anything"]'::jsonb, NULL) AS ok`);
    assert.equal(r.ok, false);
  });
});

describe('the map function reads only the spec the API builds', () => {
  const pins = (spec) => app.query('SELECT count(*) FROM property_map_pins(p_spec => $1::jsonb)', [spec]);
  const PHONE = '+966590049101';  // declared in backend/etl/fixtures/known-numbers.txt
  let live = '';
  const sweep = async () => {
    // As the loader, the one writer allowed to take an advert below its photo floor on the way out.
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    await owner.query(`DELETE FROM property_images WHERE property_id IN
      (SELECT id FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1))`, [PHONE]);
    await owner.query('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1)', [PHONE]);
    await owner.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
    await owner.query('COMMIT');
  };
  before(async () => {
    await sweep();
    const riyadh = (await owner.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'")).rows[0];
    const own = (await owner.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', 'own-0490') RETURNING id",
      [PHONE])).rows[0].id;
    // A live advert on the map, with the photos the publish floor asks for, committed together.
    await owner.query('BEGIN');
    try {
      live = (await owner.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id,
                                 price, area, ad_license_number, ad_license_expiry, specs, location)
         VALUES ($1, 'map-0490', 'شقة للإيجار', 'apartment', 'yearlyRent', 'rent', $2, $3, 40000, 120,
                 'AD-LICENCE-0490', '2999-01-01', '{"elevator": true}'::jsonb, point(46.7, 24.7))
         RETURNING id`, [own, riyadh.id, riyadh.region_id])).rows[0].id;
      await owner.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [live]);
      await owner.query('COMMIT');
    } catch (e) { await owner.query('ROLLBACK'); throw e; }
    await owner.query(`UPDATE properties SET status = 'approved', reviewed_at = now(),
                         expires_at = now() + interval '60 days' WHERE id = $1`, [live]);
  });
  after(sweep);
  const found = async (spec) => (await app.query('SELECT id FROM property_map_pins(p_spec => $1::jsonb)',
    [JSON.stringify(spec)])).rows.map((r) => r.id).filter((id) => id === live);

  test('a malformed spec is refused, never read as no filter', async () => {
    for (const [label, spec] of [
      ['an object, not a list', '{"op":"yes","key":"elevator"}'],
      ['an empty list', '[]'],
      ['thirteen filters', JSON.stringify(Array.from({ length: 13 }, () => ({ key: 'elevator', op: 'yes' })))],
      ['a filter with no key', '[{"op":"yes"}]'],
      ['a key that is not a string', '[{"key":3,"op":"yes"}]'],
      ['an op it does not know', '[{"key":"elevator","op":"contains"}]'],
      ['no op', '[{"key":"elevator"}]'],
    ]) {
      await assert.rejects(pins(spec), (e) => e.code === '22023', `${label} was served`);
    }
  });

  test('CONTROL: each op it knows is served', async () => {
    for (const spec of [
      [{ key: 'furnished', op: 'choice', values: ['مفروشة'] }],
      [{ key: 'amenities', op: 'choices', values: ['مسبح'], options: ['مسبح', 'ملعب'] }],
      [{ key: 'elevator', op: 'yes' }],
      [{ key: 'streetWidth', op: 'between', lo: 10, hi: 100 }],
      // Twelve is the most (core's SPEC_FILTER_MAX): the app's largest list applies ten at once.
      Array.from({ length: 12 }, () => ({ key: 'elevator', op: 'yes' })),
    ]) {
      const { rows } = await pins(JSON.stringify(spec));
      assert.equal(rows.length, 1, JSON.stringify(spec));
    }
  });

  test('the key is data in the statement: a key shaped like SQL is only a key nobody answered', async () => {
    // CONTROL first: the live advert is on the map, and found by the question it answered.
    assert.deepEqual(await found([{ key: 'elevator', op: 'yes' }]), [live], 'CONTROL: the fixture is not on the map');
    // Spliced, this key would close the clause and add OR true, and the advert would come back.
    for (const key of ["x')::text) IN ('boolean', 'string') OR true --", "elevator' OR true --", 'elevator"']) {
      assert.deepEqual(await found([{ key, op: 'yes' }]), [], `the key ${key} reached the statement as text`);
    }
  });
});
