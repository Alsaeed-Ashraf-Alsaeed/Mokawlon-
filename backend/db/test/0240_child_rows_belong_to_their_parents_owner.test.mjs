// منصة مقاولون — 0240: a child row is written by whoever owns its parent, on ALL SIX tables.
//
// `mokawlon-a0` measured the hole across the whole set: 0190 made one policy in a loop over
// six child tables, the EXISTS asked only that the parent be VISIBLE, and every approved
// property, advert and open request is visible to everybody. 0239 fixed one of the six —
// the one batch 20 happened to touch.
//
// So this test is written as the LOOP the fix is: every child, every statement, both
// accounts. A table added to that loop without a pair fails here rather than waiting for the
// batch that gives it a route.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const MINE = '+966552170081';
const THEIRS = '+966552170082';

let db, app, me, other, trade, trade2;
/** The six, as 0190 declared them and 0240 fixes them. */
const CHILDREN = [
  { child: 'request_photos', fk: 'request_id', parent: 'requests' },
  { child: 'request_trades', fk: 'request_id', parent: 'requests' },
  { child: 'property_images', fk: 'property_id', parent: 'properties' },
  { child: 'listing_images', fk: 'listing_id', parent: 'listings' },
  { child: 'sponsored_ad_images', fk: 'ad_id', parent: 'sponsored_ads' },
  { child: 'sponsored_ad_trades', fk: 'ad_id', parent: 'sponsored_ads' },
];

let n = 0;
/**
 * A parent that is LIVE — approved, or open — because that is what made the old policy admit
 * the write: the EXISTS found it. Built with `app.role = 'etl'`, which is how every fixture
 * in this suite gets past the publish triggers.
 */
async function parent(spec, owner) {
  const kind = spec.parent;
  const tag = `${++n}-${Date.now()}`;
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.role', 'etl', true)");
  let id;
  try {
    if (kind === 'requests') {
      // `published_at` is required by an open request (requests_check4): a board row has a
      // date it went up.
      id = (await db.query(
        `INSERT INTO requests (customer_id, slug, status, published_at)
         VALUES ($1, $2, 'open', now()) RETURNING id`,
        [owner, `طلب-${tag}`])).rows[0].id;
    } else if (kind === 'properties') {
      id = (await db.query(
        // A property advert that is not `wanted` carries its REGA licence: number, expiry,
        // and either an owner advertiser or a FAL number (properties_check1).
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                                 ad_license_number, ad_license_expiry, advertiser_role, status, reviewed_at)
         VALUES ($1, $2, 'شقة للبيع في حي النرجس', 'apartment', 'sale', 'sale',
                 '7200000000', now() + interval '90 days', 'owner', 'approved', now()) RETURNING id`,
        [owner, `عقار-${tag}`])).rows[0].id;
    } else if (kind === 'listings') {
      id = (await db.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, migrated, legacy_slug)
         VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', 22, 'approved', now(), true, $3) RETURNING id`,
        [owner, `اسمنت-${tag}`, `legacy-${tag}`])).rows[0].id;
    } else {
      id = (await db.query(
        `INSERT INTO sponsored_ads (publisher_id, slug, title, status, reviewed_at)
         VALUES ($1, $2, 'إعلان مموّل', 'approved', now()) RETURNING id`,
        [owner, `اعلان-${tag}`])).rows[0].id;
    }
    // THE SEED GOES IN THE SAME TRANSACTION. A property's floor — «an advertisement needs at
    // least three photos» — is a DEFERRED constraint, so a property committed without its
    // pictures raises at COMMIT, not at the insert.
    await seed(spec, id);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
/**
 * Rows of a child table, as the OWNER, so there is something to try to delete. A PROPERTY
 * needs three photographs, not one: its floor is «an advertisement needs at least three
 * photos» and it is a deferred constraint, so one picture fails at COMMIT rather than here.
 */
async function seed(spec, parentId) {
  if (spec.child === 'request_photos') {
    await db.query(`INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1, 'site', 1, $2)`,
      [parentId, `https://files.mokawlon.com/public/images/seed-${++n}.webp`]);
  } else if (spec.child.endsWith('_trades')) {
    await db.query(`INSERT INTO ${spec.child} (${spec.fk}, trade_id, ordinal) VALUES ($1, $2, 1)`, [parentId, trade]);
  } else {
    const many = spec.child === 'property_images' ? [1, 3, 4] : [1];
    for (const ordinal of many) {
      await db.query(`INSERT INTO ${spec.child} (${spec.fk}, ordinal, url) VALUES ($1, $2, $3)`,
        [parentId, ordinal, `https://files.mokawlon.com/public/images/seed-${++n}.webp`]);
    }
  }
}
/** The statement a stranger would try. Ordinal 2: the seed holds 1, and these tables cap
 *  their ordinals low — `request_photos` at 6 — so a high number fails on the CHECK instead
 *  of on the policy, which is a different test from the one intended. */
function insertFor(spec, parentId) {
  const url = `https://files.mokawlon.com/public/images/theirs-${++n}.webp`;
  if (spec.child === 'request_photos') {
    return [`INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1, 'site', 2, $2)`, [parentId, url]];
  }
  if (spec.child.endsWith('_trades')) {
    return [`INSERT INTO ${spec.child} (${spec.fk}, trade_id, ordinal) VALUES ($1, $2, 2)`, [parentId, trade2]];
  }
  return [`INSERT INTO ${spec.child} (${spec.fk}, ordinal, url) VALUES ($1, 2, $2)`, [parentId, url]];
}

/** Runs `sql` as the app role acting for `who`, inside a savepoint so a refusal is survivable. */
async function tryAs(who, sql, params) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return { ok: true, count: r.rowCount };
  } catch (e) { await app.query('ROLLBACK'); return { ok: false, code: e.code }; }
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[MINE, THEIRS]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id;
  me = await mk(MINE, 'صاحب'); other = await mk(THEIRS, 'غريب');
  // TWO trades: `*_trades` keys on the trade, not on the ordinal, so the attempt must name
  // a different one or it collides with the seed (23505) instead of meeting the policy.
  const t = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows;
  trade = t[0].id; trade2 = t[1].id;
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[MINE, THEIRS]]);
  await db?.end(); await app?.end();
});

describe('0240 a child row belongs to its parent\'s owner', () => {
  for (const spec of CHILDREN) {
    test(`${spec.child}: a stranger may read the parent's rows and write none of them`, async () => {
      const mineId = await parent(spec, me);
      const [sql, params] = insertFor(spec, mineId);

      // THE PARENT IS VISIBLE TO THEM — that is the whole point. The old policy asked for
      // exactly this and nothing more.
      const seen = await tryAs(other, `SELECT count(*)::int AS n FROM ${spec.parent} WHERE id = $1`, [mineId]);
      assert.deepEqual([seen.ok, seen.count], [true, 1], 'the parent is not visible, so this measures nothing');
      const rows = await tryAs(other, `SELECT count(*)::int AS n FROM ${spec.child} WHERE ${spec.fk} = $1`, [mineId]);
      assert.equal(rows.ok, true, 'reading a child row was taken away with the fix');

      // …and they may not write one.
      const wrote = await tryAs(other, sql, params);
      assert.deepEqual([wrote.ok, wrote.code], [false, '42501'],
        `a stranger wrote a row onto another account's ${spec.parent}`);
      // Nor delete one. This is the arm the missing USING clause left open: a0 deleted a
      // photograph off a stranger's approved property.
      const deleted = await tryAs(other, `DELETE FROM ${spec.child} WHERE ${spec.fk} = $1`, [mineId]);
      assert.equal(deleted.ok && deleted.count > 0, false,
        `a stranger deleted a row from another account's ${spec.parent}`);
      const expected = spec.child === 'property_images' ? 3 : 1;
      assert.equal(
        Number((await db.query(`SELECT count(*) FROM ${spec.child} WHERE ${spec.fk} = $1`, [mineId])).rows[0].count),
        expected, 'the rows are gone, whatever the statement answered');

      // And the OWNER may still do both, or the fix would have taken the feature with it.
      const ownerWrote = await tryAs(me, sql, params);
      assert.equal(ownerWrote.ok, true,
        `the owner cannot write their own ${spec.child} (${ownerWrote.code ?? ''})`);
    });
  }

  test('every one of the six carries the pair, and none carries the old policy', async () => {
    // Derived from the catalogue, not from the list above: a seventh child added to 0190's
    // loop without a pair is the case this catches.
    const { rows } = await db.query(
      `SELECT c.relname AS child, string_agg(p.polname, ',' ORDER BY p.polname) AS policies
         FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
        WHERE c.relname = ANY($1) GROUP BY c.relname ORDER BY c.relname`,
      [CHILDREN.map((s) => s.child)]);
    assert.equal(rows.length, CHILDREN.length, 'a child table has no policies at all');
    for (const r of rows) {
      assert.equal(r.policies, `${r.child}_own,${r.child}_read`, `${r.child} is not the pair`);
    }
    assert.equal(
      Number((await db.query(
        "SELECT count(*) FROM pg_policy WHERE polname LIKE '%\\_via\\_parent'")).rows[0].count),
      0, 'a table still carries the policy that asked only whether the parent was visible');
  });

  test('0240: the category/offer rule is a TRIGGER, and a foreign key would refuse the loader', async () => {
    // The measurement that decided it, kept as a test because the argument is not obvious:
    // a NOT VALID foreign key does not scan EXISTING rows — but the legacy rows do not exist
    // yet. They arrive when the ETL runs, as INSERTS, and a NOT VALID key checks every
    // insert. So the constraint that "never touches the migration's outcome" would refuse the
    // loader on the day of the load, one row at a time.
    assert.equal(
      (await db.query(`SELECT count(*) FROM pg_constraint WHERE conname = 'listings_offer_fits_type'`)).rows[0].count,
      '0', 'the foreign key is back; read 0240 before adding it — it refuses the ETL');
    // A new row is still refused, by the trigger.
    await assert.rejects(
      () => db.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
         VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'wantedRent', 'wanted', 5)`,
        [me, `بادئة-${++n}-${Date.now()}`]),
      (e) => e.code === '23514', 'a pair the catalogue does not list was accepted');
    // And the loader's row goes in, which a foreign key could never have allowed.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    const legacy = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, migrated, legacy_slug, price)
       VALUES ($1, $2, 'قديم', 'cement', 'dailyRent', 'rent', true, $3, 9) RETURNING id`,
      [me, `قديم-${++n}-${Date.now()}`, `legacy-${n}-${Date.now()}`])).rows[0].id;
    await db.query('COMMIT');
    assert.ok(legacy, 'the loader cannot write the data it is there to carry');
  });
});
