// منصة مقاولون — 0445 (the owner's deal ask, 13 Nov 2026, part a): after the person named answers «لا», the publisher may ask them
// again at once. A «لا» may be a mistake.
//
//   B  the behaviour is proved where each door is tested, the way production calls it: 0396's test (a property: asked again at
//      once, told again, and their «نعم» closes the ad; the pair's meter stops the fourth question about one ad to one person in a
//      day), 0413's (a good: the same), and the API's (deal.db.test.ts: the door and the strip, which offers the ad again at once).
//   N  no installed function answers `declined_recently` any more: read from the catalogue, not from the files.
//   M  both doors are 0440's statement with ONE counted change (0301's method, file against file): the 24-hour block gives way to a
//      comment; the installed texts are the last migration's; the file says nothing else; the grants are as installed; the comments
//      are as 0440 left them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_after_a_no_the_publisher_may_ask_again_at_once.sql'));
const NUM = FILE?.slice(0, 4);
const EARLIER = '0440_a_proposal_made_while_the_person_named_leaves_waits_and_is_refused.sql';

let db;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(async () => { await db?.end(); });

const bodies = (file, name) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    assert.ok(open, `${file}: no body found after ${name}(`);
    const start = m.index + open.index + open[0].length;
    const end = sql.indexOf(open[1], start);
    assert.ok(end > start, `${file}: the body of ${name} is not closed`);
    out.push(sql.slice(start, end));
  }
  return out;
};
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;

describe('N no door answers declined_recently any more', () => {
  test('no installed function in public names it', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS f FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc LIKE '%declined_recently%' ORDER BY 1`);
    assert.deepEqual(rows, []);
  });
});

describe('M both doors are 0440\'s with one counted change, and the file says nothing else', () => {
  // ---- the change, written here apart from the migration ----------------------------------------------------------------------------
  // 0396's and 0413's refusal of the same person for 24 hours after a «لا», as 0440 restated it, in each door.
  const BLOCK = (table, col, param) => `  IF EXISTS (SELECT 1 FROM ${table} d
              WHERE d.${col} = ${param} AND d.taker_id = taker AND d.state = 'declined'
                AND d.answered_at > now() - interval '24 hours') THEN
    outcome := 'declined_recently'; RETURN;
  END IF;
`;
  const GONE = () => `  -- ${NUM}: a «لا» no longer bars asking the same person again (owner, 13 Nov 2026: a refusal may be a mistake). What bounds
  -- asking again is the meters below: three a day to one person, whatever they answered.
`;
  const DOORS = [['property_deal_propose', BLOCK('property_deals', 'property_id', 'p_property')],
    ['listing_deal_propose', BLOCK('listing_deals', 'listing_id', 'p_listing')]];
  for (const [name, place] of DOORS) {
    test(`${name}: the migration's body is 0440's with the block taken out; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.equal(earlier?.file, EARLIER);
      assert.equal(occurrences(earlier.body, place), 1, 'the block is not in 0440\'s body exactly once');
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], earlier.body.replace(place, GONE()), `${FILE} is not 0440's body without the block — the restatement changed something else`);
      assert.equal(occurrences(mine[0], 'rate_limit_take('), 2, 'CONTROL: both meters are still taken');
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
    });
  }

  test('the file defines the two doors and nothing else, each with its grant', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), DOORS.map(([name]) => name));
    const top = sql.replace(/AS \$\$[\s\S]*?\$\$;/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT', 'CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
  });

  test('the grants are as installed: security definers of the owner, search_path = public, executable by the app and nobody else; the comments are as 0440 left them', async () => {
    for (const [name] of DOORS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public,
                obj_description(p.oid, 'pg_proc') AS comment
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [name === 'listing_deal_propose' ? 'listing_deal_propose(uuid,uuid,numeric)' : `${name}(uuid,uuid)`]);
      // 0556 (goods PT1c-b) gave the goods door a third argument, the amount: the installed signature is read by name.
      const { comment, ...grant } = r;
      assert.deepEqual(grant, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false }, name);
      assert.ok(comment.endsWith(' 0440: the person named\'s account row is taken FOR SHARE before they are read as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.'),
        `${name}: the comment is not as 0440 left it`);
    }
  });
});
