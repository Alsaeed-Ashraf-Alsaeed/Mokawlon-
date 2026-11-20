// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0494_the_board_and_the_map_find_an_answer_by_containment.sql`: the two helpers a containment
// is built from, that the planner turns them into a constant (so the statistics on specs are read) and that the index
// on specs answers it; that the three arms find exactly the answers 0490's clauses found, over answers stored every
// way a writer could have stored them, with 0490's clauses written out here as they were; and that both functions
// refuse an option that is not text. What the filters find over real adverts, through the routes:
// `api/test/properties-spec-filter.db.test.ts`; the board's and the map's statements against core's:
// `api/test/property-board-page.db.test.ts` and `api/test/property-pins.db.test.ts`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

let owner, app;
before(async () => {
  owner = new pg.Client({ connectionString: databaseUrl() });
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  await owner.connect();
  await app.connect();
  const who = (await app.query('SELECT current_user')).rows[0].current_user;
  assert.equal(who, 'mokawlon_app', 'the helpers are certified as the role core reads G1 as');
});
after(async () => { await owner?.end(); await app?.end(); });

describe('spec_answer_is and spec_answer_holds write the one-key objects a containment asks for', () => {
  test('each answer, in order, as the object it is in specs; the key and the answer are data', async () => {
    const CASES = [
      ['spec_answer_is', 'pool', [true, 'true'], [{ pool: true }, { pool: 'true' }]],
      ['spec_answer_is', 'furnished', ['مفروشة بالكامل', 'غير مفروشة'],
        [{ furnished: 'مفروشة بالكامل' }, { furnished: 'غير مفروشة' }]],
      // A key or an option holding what a path or a literal would read as syntax stays one key, one string.
      ['spec_answer_is', 'k"q.{x},y', ['a"b\\c', '{1,2}'], [{ 'k"q.{x},y': 'a"b\\c' }, { 'k"q.{x},y': '{1,2}' }]],
      ['spec_answer_holds', 'utilities', ['ماء', 'غاز مركزي'], [{ utilities: ['ماء'] }, { utilities: ['غاز مركزي'] }]],
      ['spec_answer_holds', 'k"q', ['a"b'], [{ 'k"q': ['a"b'] }]],
      ['spec_answer_is', 'k', [], []],
      ['spec_answer_holds', 'k', [], []],
    ];
    for (const [fn, key, answers, want] of CASES) {
      const { rows: [r] } = await app.query(`SELECT to_jsonb(${fn}($1::text, $2::jsonb)) AS got`, [key, JSON.stringify(answers)]);
      assert.deepEqual(r.got, want, `${fn}(${key}, ${JSON.stringify(answers)})`);
    }
  });

  test('STRICT: no key or no answers is no containment at all', async () => {
    for (const fn of ['spec_answer_is', 'spec_answer_holds']) {
      const { rows: [r] } = await app.query(`SELECT ${fn}(NULL, '[true]') IS NULL AS k, ${fn}('k', NULL) IS NULL AS a`);
      assert.deepEqual({ ...r }, { k: true, a: true }, fn);
    }
  });

  test('IMMUTABLE, STRICT, PARALLEL SAFE, sql, not a definer; the app role may call them (core reads G1 as it)', async () => {
    const { rows } = await owner.query(
      `SELECT proname, provolatile, proisstrict, proparallel, prosecdef, (SELECT lanname FROM pg_language l WHERE l.oid = prolang) AS lang,
              has_function_privilege('mokawlon_app', oid, 'EXECUTE') AS app
         FROM pg_proc WHERE proname IN ('spec_answer_is', 'spec_answer_holds') AND pronamespace = 'public'::regnamespace
        ORDER BY proname`);
    assert.deepEqual(rows.map((r) => ({ ...r })), ['spec_answer_holds', 'spec_answer_is'].map((proname) => ({
      proname, provolatile: 'i', proisstrict: true, proparallel: 's', prosecdef: false, lang: 'sql', app: true })));
  });

  test('THE PLANNER CALLS THEM WHILE IT PLANS: the plan holds the array, with the key and the answers bound', async () => {
    // How both definers bind them (EXECUTE … USING) and how the driver binds core's statement: values, not text.
    const { rows } = await owner.query(
      `EXPLAIN (VERBOSE, COSTS OFF) SELECT id FROM properties p WHERE p.specs @> ANY(spec_answer_is($1::text, $2::jsonb))`,
      ['pool', JSON.stringify([true, 'true'])]);
    const plan = rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.ok(plan.includes(`@> ANY ('{"{\\"pool\\": true}","{\\"pool\\": \\"true\\"}"}'::jsonb[])`),
      `the plan does not hold the array the statistics are read with:\n${plan}`);
    assert.doesNotMatch(plan, /spec_answer_is/, 'the helper is called per row, after planning');
  });

  test('and the index on specs answers the containment, which it could not do for 0490\'s clause', async () => {
    const plan = async (where) => {
      await owner.query('BEGIN');
      try {
        await owner.query('SET LOCAL enable_seqscan = off');
        return (await owner.query(`EXPLAIN (COSTS OFF) SELECT id FROM properties WHERE ${where}`)).rows
          .map((r) => r['QUERY PLAN']).join('\n');
      } finally { await owner.query('ROLLBACK'); }
    };
    for (const where of [`specs @> ANY(spec_answer_is('pool', '[true, "true"]'))`,
      `specs @> ANY(spec_answer_holds('utilities', '["ماء"]'))`]) {
      assert.match(await plan(where), /Bitmap Index Scan on properties_specs/, `${where} is not answered by the index`);
    }
    // THE CONTROL: 0490's yes, under the same setting, cannot use it.
    assert.doesNotMatch(
      await plan(`(jsonb_typeof(specs -> 'pool') IN ('boolean', 'string') AND (specs ->> 'pool') = 'true')`),
      /properties_specs/, 'CONTROL: 0490\'s clause reached the index after all');
  });
});

describe('the three arms find exactly the answers 0490\'s clauses found', () => {
  // 0490's clauses as they were (core/properties.ts before 0494), over `s`, and 0494's, side by side. In a WHERE a NULL
  // is no match, so each is read through coalesce.
  const OLD = {
    yes: `(jsonb_typeof(s -> $2::text) IN ('boolean', 'string') AND (s ->> $2::text) = 'true')`,
    choice: `(jsonb_typeof(s -> $2::text) = 'string' AND (s ->> $2::text) = ANY($3::text[]))`,
    choices: `((s -> $2::text) ?| $3::text[] AND spec_choices_published(s -> $2::text, $4::text[]))`,
  };
  const NEW = {
    yes: `(s @> ANY(spec_answer_is($2::text, '[true, "true"]'::jsonb)))`,
    choice: `(s @> ANY(spec_answer_is($2::text, to_jsonb($3::text[]))))`,
    choices: `(s @> ANY(spec_answer_holds($2::text, to_jsonb($3::text[]))) AND spec_choices_published(s -> $2::text, $4::text[]))`,
  };
  /** Every way a writer could have stored an answer at `key`, and specs that are not what the arms expect at all. */
  const shapes = (key) => {
    const at = (v) => ({ [key]: v });
    return [
      at(true), at(false), at('true'), at('false'), at('TRUE'), at(' true'), at('true '), at('yes'), at(1), at(0), at('1'),
      at(null), at([true]), at(['true']), at({ x: true }), at({ true: 1 }), at('3'), at(3), at(['3']), at([3]),
      at(['3', 'x']), at(['x', 'أخرى: z']), at(['3', 'y']), at([['3']]), at({ 3: 1 }), at('مفروشة'), at(['مفروشة']),
      at('مفروشة بالكامل'), at(''), at([]), at({}), at('a"b\\c'), at(['a"b\\c']), at(['x', 'a"b\\c']), at('أخرى: 3'),
      { ...at(true), other: 1 }, {}, { a: at(true) }, { a: at('3') }, { [key.toUpperCase()]: true }, { [`${key} `]: true },
      [at(true)], [at('3')], key, 3, true, null,
    ];
  };
  const RUNS = [
    ['yes', null, null],
    ['choice', ['3', 'مفروشة'], null],
    ['choice', ['a"b\\c', 'true', ''], null],
    ['choices', ['3'], ['3', 'x']],
    ['choices', ['x', 'a"b\\c'], ['3', 'x', 'a"b\\c']],
  ];

  test('each arm, over every stored shape, for a plain key and one holding a quote, as the app role', async () => {
    const wrong = [];
    let matched = 0, compared = 0;
    for (const key of ['k', 'k"q']) {
      const all = shapes(key);
      for (const [op, values, options] of RUNS) {
        const params = [JSON.stringify(all), key, ...(values ? [values] : []), ...(options ? [options] : [])];
        const { rows } = await app.query(
          `SELECT t.i, coalesce(${OLD[op]}, false) AS old, coalesce(${NEW[op]}, false) AS new
             FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS t(s, i) ORDER BY t.i`, params);
        assert.equal(rows.length, all.length, 'every shape was read');
        for (const r of rows) {
          compared++;
          if (r.old) matched++;
          if (r.old !== r.new) {
            wrong.push(`${op} ${JSON.stringify(values)} at ${key}: ${JSON.stringify(all[Number(r.i) - 1])} — 0490 ${r.old}, 0494 ${r.new}`);
          }
        }
      }
    }
    assert.deepEqual(wrong, []);
    // CONTROL: the comparison is not of two clauses that match nothing.
    assert.ok(matched >= 14, `only ${matched} of ${compared} matched`);
  });

  test('specs that are NULL match neither', async () => {
    // No list of shapes here, so every parameter moves down one: $2 is $1, $3 is $2, $4 is $3.
    const down = (clause) => clause.replace(/\$(\d)/g, (_m, n) => `$${Number(n) - 1}`);
    for (const [op, values, options] of RUNS) {
      const params = ['k', ...(values ? [values] : []), ...(options ? [options] : [])];
      const { rows: [r] } = await app.query(
        `SELECT coalesce(${down(OLD[op])}, false) AS old, coalesce(${down(NEW[op])}, false) AS new
           FROM (SELECT NULL::jsonb AS s) z`, params);
      assert.deepEqual({ ...r }, { old: false, new: false }, op);
    }
  });
});

describe('both functions refuse an option that is not text, rather than answer it otherwise', () => {
  const REFUSED = [
    ['a choice whose option is a number', '[{"key":"furnished","op":"choice","values":[5]}]', 'spec_option_not_text'],
    ['a choice whose option is a yes', '[{"key":"furnished","op":"choice","values":["مفروشة",true]}]', 'spec_option_not_text'],
    ['a choice whose options are one string', '[{"key":"furnished","op":"choice","values":"مفروشة"}]', 'spec_options_not_a_list'],
    ['a choice with no options', '[{"key":"furnished","op":"choice"}]', 'spec_options_not_a_list'],
    ['a multiChoice whose option is a number', '[{"key":"utilities","op":"choices","values":[3],"options":["3"]}]', 'spec_option_not_text'],
    ['a multiChoice with no options', '[{"key":"utilities","op":"choices","options":["ماء"]}]', 'spec_options_not_a_list'],
  ];
  const SERVED = [
    '[{"key":"furnished","op":"choice","values":["مفروشة"]}]',
    '[{"key":"furnished","op":"choice","values":[]}]',
    '[{"key":"utilities","op":"choices","values":["ماء"],"options":["ماء"]}]',
    '[{"key":"pool","op":"yes"}]',
  ];
  for (const fn of ['property_board_page', 'property_map_pins']) {
    test(`${fn}: 22023 for each, as the app role`, async () => {
      for (const [label, spec, name] of REFUSED) {
        await assert.rejects(app.query(`SELECT count(*) FROM ${fn}(p_spec => $1::jsonb)`, [spec]),
          (e) => e.code === '22023' && e.constraint === name, `${label} was not refused by ${fn} as ${name}`);
      }
      // CONTROL: text options, an empty list and a yes are served.
      for (const spec of SERVED) {
        assert.equal((await app.query(`SELECT count(*) FROM ${fn}(p_spec => $1::jsonb)`, [spec])).rows.length, 1, spec);
      }
    });
  }
});
