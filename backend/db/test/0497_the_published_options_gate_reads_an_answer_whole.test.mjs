// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0497_the_published_options_gate_reads_an_answer_whole.sql`: that spec_choices_published asks
// no sub-select, so a statement holding its options gets it written in; that it answers as 0490's reading does (0490's
// two sub-selects written out below, the oracle) for every answer and every option list, odd ones included; that the
// two lists it cannot read whole go to 0490's reading kept word for word; and that the same roles may call both. The
// speed is measured at 74,150 adverts (the migration's header): a test database's few rows say nothing about it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
let owner;
before(async () => {
  owner = new pg.Client({ connectionString: databaseUrl() });
  await owner.connect();
});
after(async () => { await owner?.end(); });

const squash = (s) => s.replace(/\s+/g, ' ').trim();
const GATE = 'spec_choices_published(jsonb, text[])';
const EACH = 'spec_choices_published_each(jsonb, text[])';
const src = async (fn) => (await owner.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [fn])).rows[0].prosrc;

// 0490's reading, as 0490 wrote it, over the columns v and o: what every pair must still answer.
const ORACLE = `CASE
    WHEN o IS NULL OR jsonb_typeof(v) IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(v) = 0 THEN false
    ELSE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) AS x
                      WHERE jsonb_typeof(x) <> 'string'
                         OR NOT ((x #>> '{}') = ANY(o) OR public.spec_other_answer(x #>> '{}')))
     AND (SELECT count(*) FROM jsonb_array_elements_text(v) AS x WHERE NOT x = ANY(o)) <= 1
  END`;

describe('the gate reads an answer whole', () => {
  test('no sub-select: a statement that holds its options gets the gate written in, not called', async () => {
    const body = await src(GATE);
    assert.equal(body.match(/\bSELECT\b/gi).length, 1, 'spec_choices_published asks a sub-select again');
    assert.ok(!/jsonb_array_elements/.test(body), 'spec_choices_published walks the answer element by element again');
    const plan = (await owner.query(`EXPLAIN (VERBOSE, COSTS OFF)
      SELECT count(*) FROM properties p WHERE spec_choices_published(p.specs -> 'utilities', ARRAY['كهرباء', 'ماء'])`))
      .rows.map((r) => r['QUERY PLAN']).join('\n');
    const filter = plan.split('\n').find((l) => /Filter:/.test(l)) ?? '';
    assert.ok(/CASE WHEN/.test(filter) && !/spec_choices_published\(/.test(filter),
      `the planner calls the gate instead of writing it into the statement: ${filter.trim().slice(0, 160)}`);
  });

  test('the two lists it cannot read whole go to 0490\'s reading, kept word for word', async () => {
    const mig = readFileSync(join(HERE, '..', 'migrations', '0490_the_board_filters_by_one_types_own_questions.sql'), 'utf8');
    const head = 'CREATE FUNCTION spec_choices_published(v jsonb, options text[]) RETURNS boolean\nLANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$';
    const at = mig.indexOf(head);
    assert.ok(at >= 0, '0490 no longer defines the gate as this test reads it');
    const was = mig.slice(at + head.length, mig.indexOf('$$;', at + head.length));
    assert.equal(squash(await src(EACH)), squash(was), 'spec_choices_published_each is not 0490\'s reading');
    assert.ok(squash(await src(GATE)).includes(squash(
      'WHEN array_ndims(options) > 1 OR NOT options @> options THEN public.spec_choices_published_each(v, options)')),
    'the gate does not hand 0490\'s reading the lists of more than one dimension or holding a NULL');
    // `options @> options` is false exactly when a NULL is among them, whatever the list's shape.
    const { rows } = await owner.query(`SELECT o::text AS o, o @> o AS whole FROM (VALUES ('{a,b}'::text[], 1),
        ('{a,NULL}', 2), ('{NULL}', 3), ('{}', 4), ('{{a,b},{c,d}}', 5), ('{{a,NULL},{c,d}}', 6), ('[0:1]={a,b}', 7),
        ('[0:1]={NULL,b}', 8)) t(o, k) ORDER BY k`);
    assert.deepEqual(rows.map((r) => r.whole), [true, false, false, true, true, false, true, false],
      `o @> o does not say whether a NULL is among them: ${JSON.stringify(rows)}`);
  });

  test('THE SAME ANSWER AS 0490 for every answer and every option list, the odd ones included', async (t) => {
    await owner.query('BEGIN');
    try {
      // Every multiChoice list the catalogue declares, each also without its first and without its last option, and
      // the lists no caller builds. (The fixture's run, every list of every field each with any one option dropped,
      // 148,485 pairs, is in the migration's header; this is the part a test run can afford.)
      await owner.query(`CREATE TEMP TABLE os ON COMMIT DROP AS
        SELECT DISTINCT options AS o FROM spec_fields WHERE kind = 'multiChoice'
        UNION SELECT DISTINCT options[2:cardinality(options)] FROM spec_fields WHERE kind = 'multiChoice'
        UNION SELECT DISTINCT options[1:cardinality(options) - 1] FROM spec_fields WHERE kind = 'multiChoice'`);
      await owner.query(`INSERT INTO os(o) VALUES (NULL), ('{}'), (ARRAY[NULL]::text[]), (ARRAY['كهرباء', NULL]),
        (ARRAY[NULL, 'كهرباء', 'ماء']), (ARRAY['كهرباء', 'كهرباء']), (ARRAY['أخرى: x']), (ARRAY['']), (ARRAY['NULL']),
        ('{{كهرباء,ماء},{"صرف صحي","غاز مركزي"}}'), ('{{كهرباء,NULL},{ماء,"غاز مركزي"}}'), ('{{كهرباء}}'),
        ('[0:1]={كهرباء,ماء}'), ('[0:1]={NULL,ماء}')`);
      // Answers: each list itself, each option alone, a list with an option it lacks, with one and two written «أخرى»,
      // and answers of every other shape.
      await owner.query(`CREATE TEMP TABLE vs ON COMMIT DROP AS
        SELECT DISTINCT to_jsonb(options) AS v FROM spec_fields WHERE kind = 'multiChoice'
        UNION SELECT jsonb_build_array(x) FROM spec_fields f, unnest(f.options) x WHERE f.kind = 'multiChoice'
        UNION SELECT to_jsonb(options) || '["شمسي"]' FROM spec_fields WHERE kind = 'multiChoice'
        UNION SELECT to_jsonb(options) || '["أخرى: شمسي"]' FROM spec_fields WHERE kind = 'multiChoice'
        UNION SELECT to_jsonb(options) || '["أخرى: شمسي", "أخرى: ريح"]' FROM spec_fields WHERE kind = 'multiChoice'`);
      await owner.query(`INSERT INTO vs(v) VALUES (NULL), ('[]'), ('[""]'), ('["أخرى: x"]'), ('["أخرى: "]'),
        ('["أخرى:  "]'), ('["أخرى:x"]'), ('["أخرى: x","أخرى: y"]'), ('["كهرباء","كهرباء"]'), ('["شمسي","شمسي"]'),
        ('["شمسي"]'), ('["كهرباء","شمسي","ريح"]'), ('[1]'), ('["كهرباء",1]'), ('[null]'), ('["كهرباء",null]'),
        ('[true]'), ('[["كهرباء"]]'), ('[{"a":1}]'), ('"كهرباء"'), ('{}'), ('{"a":["كهرباء"]}'), ('1'), ('null'),
        ('true'), ('["أخرى: \\u0007x"]'), ('["أخرى: \\u200bx"]'), ('["أخرى: \\u00a0x\\u3000"]'), ('["NULL"]'),
        ('["كهرباء","NULL"]'), (jsonb_build_array('أخرى: ' || repeat('ب', 100))),
        (jsonb_build_array('أخرى: ' || repeat('ب', 101))), (jsonb_build_array('أخرى: ' || repeat('😀', 50))),
        (jsonb_build_array('أخرى: ' || repeat('😀', 51))), (jsonb_build_array('كهرباء', 'أخرى: ' || repeat('ب', 101)))`);
      const { rows: [r] } = await owner.query(`SELECT count(*)::int AS pairs,
          count(*) FILTER (WHERE now IS DISTINCT FROM was)::int AS differ,
          count(*) FILTER (WHERE was)::int AS published, count(*) FILTER (WHERE NOT was)::int AS refused,
          count(*) FILTER (WHERE was AND NOT odd AND jsonb_array_length(v - o) = 1)::int AS by_other,
          count(*) FILTER (WHERE was AND odd)::int AS odd_published,
          count(*) FILTER (WHERE NOT was AND odd)::int AS odd_refused,
          (SELECT count(*) FROM vs)::int AS answers, (SELECT count(*) FROM os)::int AS lists
        FROM (SELECT v, o, spec_choices_published(v, o) AS now, (${ORACLE}) AS was,
                     coalesce(array_ndims(o) > 1 OR NOT o @> o, false) AS odd
                FROM vs, os) s`);
      t.diagnostic(JSON.stringify(r));
      assert.equal(r.differ, 0, `${r.differ} of ${r.pairs} answer and list pairs are answered otherwise than 0490 answered them`);
      // CONTROLS, from the data: each way to an answer was taken.
      assert.ok(r.lists >= 20 && r.answers >= 60 && r.pairs >= 1500, `too few pairs to say anything: ${JSON.stringify(r)}`);
      assert.ok(r.published >= 100 && r.refused >= 100, `one answer was hardly ever given: ${JSON.stringify(r)}`);
      assert.ok(r.by_other >= 20, `a published answer with one written «أخرى» was hardly ever asked: ${JSON.stringify(r)}`);
      assert.ok(r.odd_published >= 5 && r.odd_refused >= 5, `the odd lists were not asked both ways: ${JSON.stringify(r)}`);
    } finally {
      await owner.query('ROLLBACK');
    }
  });

  test('IMMUTABLE, PARALLEL SAFE, sql, not a definer, no fixed path; the same callers for both', async () => {
    const { rows } = await owner.query(`SELECT p.oid::regprocedure::text AS fn, p.provolatile, p.proparallel, l.lanname,
        p.prosecdef, p.proconfig,
        (SELECT array_agg(r ORDER BY r) FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r
          WHERE has_function_privilege(r, p.oid, 'EXECUTE')) AS callers,
        has_function_privilege('public', p.oid, 'EXECUTE') AS public_may
      FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid IN ($1::regprocedure, $2::regprocedure)
      ORDER BY 1`, [GATE, EACH]);
    assert.equal(rows.length, 2);
    for (const f of rows) {
      assert.deepEqual([f.provolatile, f.proparallel, f.lanname, f.prosecdef, f.proconfig], ['i', 's', 'sql', false, null], f.fn);
      assert.equal(f.public_may, false, `PUBLIC may call ${f.fn}`);
    }
    assert.deepEqual(rows[0].callers, rows[1].callers, 'a role may call the gate but not the reading it hands odd lists to');
    assert.ok(rows[0].callers?.includes('mokawlon_app'), 'the app may not call the gate its board and map ask');
  });
});
