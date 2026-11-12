// منصة مقاولون — S3 of the shared test server's after-migrate.sql: the platform account (owner, 12 Nov 2026, first-hand to the
// session general: «Yes, «elsaid» is mine»). The account that is the platform itself gets the owner's moderation alerts and is
// never suspended (0165); on the shared server it is the account whose number is PLATFORM_PHONES in /opt/mkstage/.env.
//
// The statement is READ FROM backend/staging/after-migrate.sql, not copied here, so what this file runs is what a deploy runs.
//   P1  with no list handed in, or an empty one, it marks nobody and is not an error.
//   P2  it marks the live accounts named, Saudi or not, and nobody else; a deleted account named is not marked; a second run
//       writes nothing.
//   P3  it never unmarks: a number taken out of the list keeps its mark.
//   P4  `box hook` hands PLATFORM_PHONES in as the setting the statement reads, beside MODERATOR_PHONES.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const HERE = dirname(fileURLToPath(import.meta.url));
const STAGING = join(HERE, '..', '..', 'staging');
const AFTER_MIGRATE = readFileSync(join(STAGING, 'after-migrate.sql'), 'utf8');
const BOX = readFileSync(join(STAGING, 'box.sh'), 'utf8');

const found = AFTER_MIGRATE.match(/UPDATE accounts a SET is_platform = true[\s\S]*?SELECT count\(\*\)::int AS platform FROM accounts WHERE is_platform AND deleted_at IS NULL;/g);
const S3 = found?.length === 1 ? found[0] : null;

// Built at run time: no number is written down here. Each prefix belongs to this file alone, so its cleanup reaches no other
// file's accounts; the foreign one has the SHAPE of a non-Saudi mobile and is nobody's number.
const PREFIXES = { sa: '+9665583', it: '+39300061' };
let seq = 0;
const phone = (kind = 'sa') => `${PREFIXES[kind]}${String(++seq).padStart(5, '0')}`;

let db;

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => inEtl('DELETE FROM accounts WHERE phone LIKE ANY ($1::text[])', [Object.values(PREFIXES).map((p) => `${p}%`)]);
const mk = async (name, kind = 'sa') => {
  const r = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id, phone', [phone(kind), name])).rows[0];
  return r;
};
const marks = async (ids) => Object.fromEntries((await db.query('SELECT id, is_platform FROM accounts WHERE id = ANY ($1)', [ids])).rows.map((r) => [r.id, r.is_platform]));
const platformCount = async () => (await db.query('SELECT count(*)::int AS n FROM accounts WHERE is_platform AND deleted_at IS NULL')).rows[0].n;

/** One run the way `box hook` makes one: its own session, the list handed in as a STARTUP OPTION (PGOPTIONS), one transaction. */
const hook = async (list) => {
  const c = new pg.Client({ connectionString: OWNER_URL, ...(list === undefined ? {} : { options: `-c mokawlon.platform_phones=${list}` }) });
  await c.connect();
  try { await c.query('BEGIN'); const r = await c.query(S3); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { await c.end(); }
};

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await cleanup();
});
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); }
});

describe('S3 the platform account, as after-migrate.sql writes it', () => {
  test('the statement is in after-migrate.sql exactly once', () => {
    assert.ok(S3, 'one UPDATE … is_platform … and its SELECT, in backend/staging/after-migrate.sql');
  });

  test('P1 with no list handed in (the setting does not exist), or an empty one, it marks nobody and is not an error', async () => {
    const a = await mk('P1 not named');
    const before = await platformCount();
    const [, shown] = await hook();
    assert.equal(typeof shown.rows[0].platform, 'number', 'the deploy log shows a count');
    await hook('');
    assert.equal(await platformCount(), before);
    assert.deepEqual(await marks([a.id]), { [a.id]: false });
  });

  test('P2 it marks the live accounts named, Saudi or not, and nobody else; a deleted one named is not marked; a second run writes nothing', async () => {
    const sa = await mk('P2 saudi'), it = await mk('P2 italian', 'it'), other = await mk('P2 not named'), gone = await mk('P2 deleted');
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone.id]);
    const nobody = `${PREFIXES.sa}99999`;   // named, and not an account: it marks nothing and breaks nothing
    const list = [sa.phone, it.phone, gone.phone, nobody].join(',');
    const before = await platformCount();
    const [, shown] = await hook(list);
    assert.deepEqual(await marks([sa.id, it.id, other.id, gone.id]), { [sa.id]: true, [it.id]: true, [other.id]: false, [gone.id]: false });
    assert.equal(shown.rows[0].platform, before + 2, 'the deploy log counts the live marked accounts');
    const stamp = async () => (await db.query('SELECT id, xmin::text AS x FROM accounts WHERE id = ANY ($1) ORDER BY id', [[sa.id, it.id]])).rows;
    const first = await stamp();
    await hook(list);
    assert.deepEqual(await stamp(), first, 'a second run rewrites no row (IS DISTINCT FROM)');
  });

  test('P3 it never unmarks: a number taken out of the list keeps its mark', async () => {
    const x = await mk('P3 marked'), y = await mk('P3 next');
    await hook(x.phone);
    await hook(y.phone);
    assert.deepEqual(await marks([x.id, y.id]), { [x.id]: true, [y.id]: true });
    await hook('');
    assert.deepEqual(await marks([x.id, y.id]), { [x.id]: true, [y.id]: true });
  });

  test('P4 `box hook` hands PLATFORM_PHONES in as mokawlon.platform_phones, in the same startup options as the moderators', () => {
    const line = BOX.split('\n').find((l) => l.includes('PGOPTIONS=') && l.includes('mkstage-db psql'));
    assert.ok(line, 'the hook line of box.sh');
    assert.ok(line.includes('-c mokawlon.moderator_phones=$(get MODERATOR_PHONES'), line);
    assert.ok(line.includes('-c mokawlon.platform_phones=$(get PLATFORM_PHONES'), line);
    assert.ok(S3.includes("current_setting('mokawlon.platform_phones', true)"), 'the statement reads the same setting');
  });
});
