// منصة مقاولون — the worker's statements mean what they say whatever standard_conforming_strings is (the review of W-7c,
// N1), without a database: literal() against node-pg's own escapeLiteral, every value the worker splices taken from an
// allowlist of shapes, and the boot's check of its login and the setting, in that order.
//
// The database half — each literal read back as exactly its value with the setting on and off, and the boot refusing a
// session with it off — is worker-strings.db.test.ts.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { assertWorkerConnection, literal } from '../src/worker.ts';
import { StartupRefused } from '../../core/src/connection.ts';
import { HOSTILE } from './worker-strings-values.ts';


describe('literal() is libpq\'s escaping', () => {
  test('the same constant node-pg\'s escapeLiteral writes, for every value', () => {
    // escapeLiteral puts a space before E; the worker's splices sit after "(" or ", ", where it is not needed.
    for (const v of HOSTILE) assert.equal(literal(v), pg.escapeLiteral(v).trimStart(), JSON.stringify(v));
    // CONTROL: the corpus reaches both forms, plain and E''.
    assert.ok(HOSTILE.some((v) => literal(v).startsWith("E'")) && HOSTILE.some((v) => literal(v).startsWith("'")));
  });
});

describe('every value the worker splices is written by literal()', () => {
  // Read from the source: each template literal handed to `db.query`, and each `${…}` inside it. The `Db` takes one
  // string, so these are the only places a value meets a statement. An ALLOWLIST of what may be spliced, not a list of
  // spellings to refuse: a call of literal() that is the whole expression, an integer forced by `| 0`, a boolean
  // compared to true, or a choice between those and NULL.
  const src = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
  const templates = [...src.matchAll(/db\.query\(\s*`([^`]*)`/g)].map((m) => m[1]);
  const spliced = templates.flatMap((t) => [...t.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1].trim()));
  /** `name(…)` with its own closing parenthesis as the expression's last character: `literal(a) + b` is not one. */
  const wholeCall = (e: string, name: string): boolean => {
    if (!e.startsWith(`${name}(`) || !e.endsWith(')')) return false;
    let depth = 0;
    for (let i = name.length; i < e.length; i++) {
      if (e[i] === '(') depth++;
      else if (e[i] === ')' && --depth === 0) return i === e.length - 1;
    }
    return false;
  };
  const safe = (e: string): boolean => wholeCall(e, 'literal')
    || /^Number\([\w.]+\) \| 0$/.test(e)
    || /^[\w.[\]]+ === true$/.test(e)
    || ((m) => m !== null && [m[2], m[3]].every((arm) => arm === "'NULL'" || wholeCall(arm, 'literal')))(/^(.+?) \? (.+) : (.+)$/.exec(e));

  test('nothing else is spliced', () => {
    // The set, counted from the source: 22 literal() calls (seven acks; three fails, each an id and a reason; the two
    // jobs' ids; a token and its reason; the uploads' and the evidence's ids; the nafath payload's three), two batch
    // sizes and an ordinal by `| 0`, a by_system boolean, and two choices (the actor, the name): 28. A new splice
    // moves it. (Predicted 26 by hand first, counting each fail once: the walk is what counted.)
    assert.deepEqual(spliced.filter((e) => !safe(e)), [], 'spliced by hand');
    assert.equal(spliced.length, 28, `the walk found ${spliced.length}: ${spliced.join(' · ')}`);
  });

  test('CONTROL — the allowlist refuses the shapes the old worker spliced', () => {
    for (const bad of ['id', 'String(e.aggregate_id)', 'p.transaction', 'literal(a) + b', "x ? literal(a) : raw"]) {
      assert.equal(safe(bad), false, bad);
    }
  });
});

describe('the boot asserts the worker login, then standard strings', () => {
  const fake = (who: string, scs: string) => {
    const asked: string[] = [];
    return { asked, async query(sql: string) {
      asked.push(sql);
      if (sql.includes('current_user')) return { rows: [{ u: who }] };
      if (sql.includes('standard_conforming_strings')) return { rows: [{ standard_conforming_strings: scs }] };
      throw new Error(`not told how to answer: ${sql}`);
    } };
  };

  test('the worker with the setting on starts', async () => {
    const db = fake('mokawlon_worker', 'on');
    await assertWorkerConnection(db);
    assert.equal(db.asked.length, 2, 'both were asked');
  });

  test('the worker with it off is refused, naming its own login in the remedy', async () => {
    await assert.rejects(assertWorkerConnection(fake('mokawlon_worker', 'off')), (err: unknown) =>
      err instanceof StartupRefused && err.message.startsWith("standard_conforming_strings is 'off'")
      && err.message.includes('ALTER ROLE mokawlon_worker SET standard_conforming_strings = on;'));
  });

  test('another login is refused for the login, before the setting is asked', async () => {
    const db = fake('mokawlon_app', 'off');
    await assert.rejects(assertWorkerConnection(db), /not mokawlon_app/);
    assert.equal(db.asked.length, 1, 'the setting was asked of the wrong login');
  });
});
