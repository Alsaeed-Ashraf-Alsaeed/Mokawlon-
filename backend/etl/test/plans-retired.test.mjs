// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The plans loader is retired, and the load runs without it (pathwalk D5a, the payment-plan removal; the owner, 27 Nov 2026,
// first-hand: «the payemnt plan remove it , but keep the notifcations as they are»). The plan's five tables keep every row (the
// owner, 17 Sep 2026: delete = mark only), and nothing in the load writes or reads them. No database: what is held here is what
// the package declares, and that holds with or without one.
//
//   the loader   `src/load/plans.mjs` does not exist. Its CONTROL: the loaders beside it are read from the same directory
//   the order    no loader runs `after` a loader that does not exist. `load.mjs` refuses a run whose `after` names a loader not
//                in it (exit 2), so a stale `'plans'` left in `jobs.mjs` would have stopped the cutover load at its first
//                step. Its CONTROL: the census reads the real `after` lists, and `jobs` still follows the three it needs
//   the tables   no loader targets a plan table, and no code in `src` outside `transitions.mjs` names one. `transitions.mjs`
//                must: it keys an entry by every UPDATE-only trigger the schema still has, and two of the plan's triggers
//                stay with its rows (`plan_stage_events_append_only`, `project_plans_touch`). Its CONTROL: the predicate
//                finds a plan table in planted SQL, and passes the same names in a comment
//   the words    the quarantine catalogue has no entry only the plans loader raised
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { REASONS, FLAGS } from '../src/quarantine.mjs';

const SRC = new URL('../src/', import.meta.url);
const LOAD = new URL('../src/load/', import.meta.url);
const PLAN_TABLES = ['project_plans', 'plan_stages', 'plan_stage_photos', 'plan_stage_events', 'stage_transitions'];
/** What only the plans loader raised, read from its file at 8cc514b72 (each named there and nowhere else in `src`). */
const ITS_WORDS = ['plan_orphan', 'plan_duplicate_stage', 'plan_no_hire', 'plan_no_stages', 'plan_amount_unreadable',
                   'plan_overflow', 'plan_time_assumed', 'completed_by_schedule', 'stage_key_deduped'];

const loaders = async () => {
  const names = readdirSync(LOAD).filter((f) => f.endsWith('.mjs')).map((f) => f.replace(/\.mjs$/, '')).sort();
  return Promise.all(names.map(async (n) => ({ file: n, mod: await import(new URL(`${n}.mjs`, LOAD).href) })));
};

/** The lines of `src` that are code: a `//` line or a ` * ` line of a block comment is prose. */
const codeLines = (src) => src.split('\n').filter((l) => {
  const t = l.trimStart();
  return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
});
const namesPlanTable = (src) => codeLines(src).some((l) => PLAN_TABLES.some((t) => new RegExp(`\\b${t}\\b`).test(l)));

describe('the plans loader is retired, and the load runs without it', () => {
  test('its file is gone; the loaders beside it are read from the same directory', async () => {
    assert.equal(existsSync(new URL('plans.mjs', LOAD)), false, 'src/load/plans.mjs is back');
    const all = await loaders();
    // CONTROL: the directory is the loaders' own.
    assert.ok(all.length >= 15, `only ${all.length} loaders were read`);
    for (const one of ['jobs', 'engagements', 'requests', 'reviews']) {
      assert.ok(all.some((l) => l.file === one), `${one}.mjs was not read: the census is wrong`);
    }
  });

  test('no loader runs after a loader that does not exist, and jobs still follows the three it needs', async () => {
    const all = await loaders();
    const ids = new Set(all.map((l) => l.mod.id));
    const dangling = all.flatMap((l) => (l.mod.after ?? []).filter((n) => !ids.has(n)).map((n) => `${l.mod.id} after ${n}`));
    assert.deepEqual(dangling, [], 'load.mjs refuses this run at its first step');
    // CONTROL: the lists are read, and the one the retirement changed is what it must be.
    assert.ok(all.filter((l) => (l.mod.after ?? []).length > 0).length >= 10, 'the after lists were not read');
    assert.deepEqual(all.find((l) => l.mod.id === 'jobs').mod.after, ['contractors', 'requests', 'engagements']);
    assert.equal(ids.has('plans'), false);
  });

  test('no loader targets a plan table, and no code in src outside transitions.mjs names one', async () => {
    for (const { mod } of await loaders()) {
      for (const key of ['targets', 'entities']) {
        const hit = (mod[key] ?? []).filter((t) => PLAN_TABLES.includes(t));
        assert.deepEqual(hit, [], `${mod.id} declares ${key} ${hit.join(', ')}`);
      }
    }
    // CONTROL: in code it is found, in a comment it is not, and a longer name is another word.
    assert.equal(namesPlanTable('    `SELECT count(*)::int FROM project_plans`);'), true);
    assert.equal(namesPlanTable("  plan_stages: { plan_stage_move: 'x' },"), true);
    assert.equal(namesPlanTable('// a schedule wrote `project_plans` (0329)'), false);
    assert.equal(namesPlanTable(' * `plan_stage_events` records how it got there'), false);
    assert.equal(namesPlanTable('  const plan_stages_due = 1;'), false);

    let read = 0;
    for (const f of readdirSync(SRC, { recursive: true }).filter((n) => n.endsWith('.mjs'))) {
      read++;
      if (f === 'transitions.mjs') continue;
      assert.equal(namesPlanTable(readFileSync(new URL(f, SRC), 'utf8')), false, `src/${f} names a plan table in code`);
    }
    assert.ok(read > 30, `only ${read} files were read`);
    // CONTROL: the one file let through does name them, so the exemption is not hiding an empty read.
    assert.equal(namesPlanTable(readFileSync(new URL('transitions.mjs', SRC), 'utf8')), true);
  });

  test('the quarantine catalogue has no entry only the plans loader raised', () => {
    const left = ITS_WORDS.filter((w) => w in REASONS || w in FLAGS);
    assert.deepEqual(left, [], 'a word nothing raises any more');
    assert.deepEqual([...Object.keys(REASONS), ...Object.keys(FLAGS)].filter((k) => k.startsWith('plan_')), []);
    // CONTROL: the catalogue is read.
    assert.ok('job_deduped' in FLAGS && 'jobs_without_profile' in REASONS);
  });
});
