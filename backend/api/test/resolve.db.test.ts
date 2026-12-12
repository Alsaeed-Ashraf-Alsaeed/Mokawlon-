// منصة مقاولون — H12 against the catalogue and against real rows.
//
// `TARGETS` is a hand-written table of two things a fake can never check: an
// `entity` that must be a valid `notification_target` label, and a `view` name
// interpolated into SQL. A misspelled entity is 22P02 at runtime; a misspelled
// view is 42P01. Both are invisible to the unit suite, which only reads what the
// statement SAYS.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { resolveTarget, TARGETS, TARGET_TYPES, REFUSED } from '../../core/src/resolve.ts';
import { describeRejection } from '../../core/src/errors.ts';

/** Who this file's contractor addresses are charged to (0582, legal issue 31e): its own key, never the shared 'unnamed' meter, so
 * nothing another run left on that meter can refuse these. Charged inside this file's transaction, which is rolled back. */
const METER_KEY = 'test-resolve-db';
const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let client: pg.Client | null = null, why = '';

const via = (c: pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

// Declared in `backend/etl/fixtures/known-numbers.txt`.
const SUBJECT = '+966590007002';
let accountId = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('SELECT 1');
  } catch (err) {
    client = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  await client.query('BEGIN');
  await client.query("SET LOCAL app.role = 'etl'");

  const { rows: [a] } = await client.query(
    `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مقاول','h12-subject') RETURNING id`,
    [SUBJECT]);
  await client.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [a.id]);
  accountId = a.id as string;
  // The legacy address the old site gave this contractor: their phone.
  await client.query(
    `INSERT INTO legacy_slugs (entity, old_slug, entity_id)
     VALUES ('worker'::notification_target, $1, $2)`, [SUBJECT, a.id]);
});
after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — H12 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

describe('H12 s hand-written table matches the catalogue', () => {
  test('EVERY ENTITY IS A REAL notification_target LABEL', async (t) => {
    if (needDb(t)) return;
    // A label this file spells wrong is 22P02 the first time a user taps an old
    // notification, and the two spellings live in different files.
    const { rows } = await client!.query(
      'SELECT unnest(enum_range(NULL::notification_target))::text AS v');
    const labels = rows.map((r) => r.v as string);
    for (const t2 of TARGET_TYPES) {
      assert.ok(labels.includes(TARGETS[t2].entity),
        `${t2} maps to entity '${TARGETS[t2].entity}', and the enum holds ${labels.join(', ')}`);
    }
    // AND `chat` IS REFUSED THOUGH IT IS A LABEL SINCE 0449. Until then it was no
    // label at all: on Firestore a chat target is "only ever carried by a push
    // payload, never by an inbox document" (`notification_model.dart`), so no
    // Firebase-era notice holds one and the ETL writes no `legacy_slugs` row of
    // it. 0449 added it for the Postgres inbox: since 0450 a deal's notice names
    // the conversation it opens by its uuid, which the app opens through J3 and
    // never through this endpoint, whose whole subject is the legacy addresses.
    // So the refusal stays the only answer: there is still nothing to resolve.
    assert.deepEqual([...REFUSED], ['chat']);
    for (const r of REFUSED) {
      assert.ok(labels.includes(r), `'${r}' is no notification_target: 0449 added it, and the inbox names chats by it`);
      assert.equal((await client!.query('SELECT count(*)::int AS n FROM legacy_slugs WHERE entity = $1::notification_target', [r])).rows[0].n, 0,
        `a legacy address of kind '${r}' exists, so refusing it withholds something the database could answer`);
    }

    // `good` IS a label and nothing is ever stored under it — the ETL writes
    // goods' addresses under `listing`, which is why `TARGETS.good.entity` is
    // 'listing'. The label exists because the APP sends it.
    assert.ok(labels.includes('good'), 'the app sends a target the enum does not name');
    assert.equal(TARGETS.good.entity, 'listing');
  });

  test('EVERY VIEW EXISTS AND CARRIES id AND slug', async (t) => {
    if (needDb(t)) return;
    // The view name is interpolated. It comes only from this table, so the
    // safety is that the table is right — which is a fact about the database.
    for (const t2 of TARGET_TYPES) {
      const view = TARGETS[t2].view;
      const { rows } = await client!.query(
        `SELECT count(*) FILTER (WHERE column_name = 'id')::int   AS has_id,
                count(*) FILTER (WHERE column_name = 'slug')::int AS has_slug
           FROM information_schema.columns WHERE table_name = $1`, [view]);
      assert.equal(rows[0].has_id, 1, `${view} has no id column, so ${t2} is 42703`);
      assert.equal(rows[0].has_slug, 1, `${view} has no slug column`);
    }
  });

  test('and every answerable type is covered, so none is silently unroutable', async (t) => {
    if (needDb(t)) return;
    // The app can send seven target types. Six are answered and one is refused
    // on purpose; a seventh appearing in the enum with no home here would be a
    // notification that taps to nothing.
    const { rows } = await client!.query(
      'SELECT unnest(enum_range(NULL::notification_target))::text AS v');
    const labels = rows.map((r) => r.v as string);
    const handled = new Set<string>([...TARGET_TYPES, ...REFUSED]);
    const orphans = labels.filter((l) => !handled.has(l));
    assert.deepEqual(orphans, [],
      `these notification targets resolve to nothing: ${orphans.join(', ')}`);
  });
});

describe('H12 resolves a real legacy address', () => {
  test('A PHONE RESOLVES TO A CONTRACTOR, through slug_resolve and the directory', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveTarget(via(client!), 'worker', SUBJECT, METER_KEY);
    assert.equal(hit?.kind, 'contractor');
    assert.equal(hit?.id, accountId);
    assert.equal(hit?.slug, 'h12-subject', 'the canonical address did not come back');
  });

  test('AND STOPS RESOLVING WHEN THE CONTRACTOR LEAVES THE DIRECTORY', async (t) => {
    if (needDb(t)) return;
    // The `legacy_slugs` row is untouched — that table outlives what it names —
    // so this is the live view refusing, which is the behaviour the module
    // claims and the one a three-month-old notification actually needs.
    await client!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [accountId]);
    assert.equal(await resolveTarget(via(client!), 'worker', SUBJECT, METER_KEY), null,
      'a deleted contractor is still reachable from an old notification');
    const { rows } = await client!.query(
      `SELECT count(*)::int AS n FROM legacy_slugs WHERE old_slug = $1`, [SUBJECT]);
    assert.equal(rows[0].n, 1, 'the legacy row went too, so this proved the wrong thing');
    await client!.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [accountId]);
  });

  test('A PROJECT RESOLVES WHILE A VISITOR MAY OPEN IT — open, closed or finished (0317) — and not once withdrawn or never published', async (t) => {
    if (needDb(t)) return;
    // A closed project's page opens for everyone since the closed tab, so a notification about it
    // reaches it; `request_shown` decides, as the board's view decided before. The customer is the
    // fixture's account: a project needs one, and nothing here is about who. That account is a contractor's, so the row is
    // written as the loader brings an old-app project over, with its Firebase id: the one way a contractor holds one (0457).
    const { rows: [r] } = await client!.query(
      `INSERT INTO requests (customer_id, slug, legacy_key, details, status, published_at, reviewed_at)
       VALUES ($1, 'h12-closed-project', 'h12-legacy-project', 'مشروع', 'closed', now(), now()) RETURNING id`, [accountId]);
    await client!.query(
      `INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('request'::notification_target, 'h12-legacy-project', $1)`, [r.id]);
    const hit = await resolveTarget(via(client!), 'request', 'h12-legacy-project');
    assert.deepEqual([hit?.kind, hit?.id, hit?.slug], ['request', r.id, 'h12-closed-project'],
      'a closed project\'s old address does not reach its page');
    await client!.query(`UPDATE requests SET status = 'pending', published_at = NULL, reviewed_at = NULL WHERE id = $1`, [r.id]);
    assert.equal(await resolveTarget(via(client!), 'request', 'h12-legacy-project'), null, 'a project never published resolves');
    await client!.query(`UPDATE requests SET status = 'closed', published_at = now(), reviewed_at = now(), deleted_at = now() WHERE id = $1`, [r.id]);
    assert.equal(await resolveTarget(via(client!), 'request', 'h12-legacy-project'), null, 'a withdrawn project resolves');
  });

  test('an address nobody minted is a miss, on every type', async (t) => {
    if (needDb(t)) return;
    for (const t2 of TARGET_TYPES) {
      assert.equal(await resolveTarget(via(client!), t2, 'no-such-address', METER_KEY), null, t2);
    }
  });
});
