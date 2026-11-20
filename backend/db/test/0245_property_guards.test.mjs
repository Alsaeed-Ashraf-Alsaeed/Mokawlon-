// منصة مقاولون — 0245: the two guards the property board was written to have.
//
// THE FIRST ASSERTION IN EACH HALF IS ABOUT A TRIGGER, NOT A FUNCTION, and that is the whole
// lesson of this migration. `trg_property_nafath` existed, fully written and commented, from
// 0080 until today and NOTHING EVER CALLED IT: 0080 said it would be attached in 0170 and 0170
// never did. `schema-audit` names the function in its list of declared definers, so the
// declaration was satisfied by the body's existence. A test that calls a guard's function
// directly, or asserts it is in `pg_proc`, cannot tell an armed guard from a disarmed one.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170088';
const VERIFIED = '+966552170089';

let db, app, plain, verified, hadNafath;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, VERIFIED]]);
  const mk = async (phone, name, nafath) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary, nafath_verified_at)
     VALUES ($1, $2, true, $3) RETURNING id`, [phone, name, nafath])).rows[0].id;
  plain = await mk(SELLER, 'معلن', null);
  verified = await mk(VERIFIED, 'معلن موثّق', new Date());
  // The switch is global, so its old value is put back in `after` whatever happens. There is
  // no row at all today, which is why the guard has been silent even where it was attached.
  hadNafath = (await db.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0] ?? null;
});
after(async () => {
  if (db) {
    await db.query("DELETE FROM app_config WHERE key = 'nafath'");
    if (hadNafath) {
      await db.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1)", [hadNafath.value]);
    }
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, VERIFIED]]);
  }
  await db?.end(); await app?.end();
});

const nafathRequired = async (on) => {
  await db.query("DELETE FROM app_config WHERE key = 'nafath'");
  if (on) {
    await db.query(
      `INSERT INTO app_config (key, value) VALUES ('nafath', '{"requiredForPublishers": true}')`);
  }
};

let n = 0;
/**
 * One advertisement with the three photographs the deferred floor demands, in ONE transaction
 * — which is also how the real door has to do it. `who` is written as the owner, so this
 * measures the triggers rather than the policies; `role` chooses between an ordinary caller
 * and the ETL, which several of these guards exempt.
 */
async function property(who, over = {}, role = 'user') {
  const tag = `${++n}-${Date.now()}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', $1, true)", [role]);
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const row = {
      property_type: 'villa', offer_type: 'sale', offer_group: 'sale',
      ad_license_number: '7000012345', ...over,
    };
    // The licence expiry is RELATIVE, and in SQL. 0247 refuses a create whose licence has
    // already lapsed, so a hard-coded date makes every one of these fixtures a test that
    // starts failing on a particular morning — and the comparison is against Riyadh's date,
    // which is not the one a JS `Date` would produce here.
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry, status)
       VALUES ($1, $2, 'فيلا للبيع في حي النرجس', $3, $4, $5, 400, $6,
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 365, $7)
       RETURNING id`,
      [who, `فيلا-${tag}`, row.property_type, row.offer_type, row.offer_group,
       row.ad_license_number, row.status ?? 'pending'])).rows[0].id;
    for (const i of [1, 2, 3]) {
      await db.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [id, i, `https://files.mokawlon.com/public/images/${tag}-${i}.webp`]);
    }
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

describe('0245 the nafath guard is attached at last', () => {
  test('a trigger uses it — the assertion the last six months of green did not make', async () => {
    const { rows } = await db.query(
      `SELECT c.relname, t.tgname, t.tgtype FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        WHERE t.tgfoid = 'trg_property_nafath'::regproc AND NOT t.tgisinternal`);
    assert.equal(rows.length, 1, 'the nafath guard is a function nothing calls again');
    assert.equal(rows[0].relname, 'properties');
    // BEFORE (bit 1) INSERT (bit 4), and NOT update (bit 16). The last part is the one that
    // matters: on UPDATE this guard would refuse the moderator's own `property_review` and the
    // worker's licence sweep, because `app_is_etl()` is false for a definer running as owner.
    assert.equal(Number(rows[0].tgtype) & 1, 1, 'the nafath guard must fire BEFORE the row lands');
    assert.equal(Number(rows[0].tgtype) & 4, 4, 'the nafath guard must fire on INSERT');
    assert.equal(Number(rows[0].tgtype) & 16, 0,
      'on UPDATE this refuses property_review and property_licence_sweep for an unverified owner');
  });

  test('with the switch on, an unverified advertiser is refused and a verified one is not', async () => {
    await nafathRequired(true);
    // CONTROL FIRST: the switch is genuinely on, or the refusal below would be measuring an
    // absent mechanism rather than a working one.
    assert.equal(
      (await db.query(`SELECT (value->>'requiredForPublishers')::boolean AS v
                         FROM app_config WHERE key = 'nafath'`)).rows[0].v, true);
    // By its name since 0498, which gave the refusal one (the API answers it from every route by that name).
    await assert.rejects(() => property(plain), (e) => e.code === '42501'
      && e.constraint === 'nafath_required', 'an unverified advertiser published anyway');
    // And the same advertisement, from somebody the state has identified.
    assert.ok(await property(verified), 'a verified advertiser was refused');
  });

  test('with the switch off — which is where it stands today — nobody is asked', async () => {
    await nafathRequired(false);
    assert.equal((await db.query("SELECT count(*) FROM app_config WHERE key = 'nafath'")).rows[0].count, '0');
    assert.ok(await property(plain), 'the guard refused while its own switch was off');
  });

  test('the ETL loads what the old app wrote', async () => {
    await nafathRequired(true);
    assert.ok(await property(plain, {}, 'etl'),
      'a backfill of legacy advertisements would stop on the first unverified owner');
    await nafathRequired(false);
  });
});

describe('0245 an offer the property type is not advertised under', () => {
  test('the trigger is attached, on INSERT and on the two columns it compares', async () => {
    const { rows } = await db.query(
      `SELECT c.relname, t.tgname, t.tgtype,
              (SELECT array_agg(a.attname::text ORDER BY a.attname) FROM unnest(t.tgattr) k(n)
                 JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = k.n) AS cols
         FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        WHERE t.tgfoid = 'trg_property_offer_fits_type'::regproc AND NOT t.tgisinternal`);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].relname, 'properties');
    assert.equal(Number(rows[0].tgtype) & 4, 4, 'must fire on INSERT');
    assert.equal(Number(rows[0].tgtype) & 16, 16, 'an EDIT can move the pair too');
    // Named columns, so an edit to the title does not pay for this lookup.
    assert.deepEqual(rows[0].cols, ['offer_type', 'property_type']);
  });

  test('a plot of land cannot be let by the night, and a villa can', async () => {
    // `residentialLand` is advertised as sale, yearlyRent, investment, auction, offPlanSale,
    // wantedBuy, wantedRent and partnership — never by the day. Before 0245 this row went in.
    await assert.rejects(
      () => property(plain, { property_type: 'residentialLand', offer_type: 'dailyRent', offer_group: 'rent' }),
      // The name, plus the two values this test sent — see 0080 for why the values stay and
      // the prose goes.
      (e) => e.code === '23514' && e.constraint === 'property_offer_fits_type'
        && e.message.includes('residentialLand') && e.message.includes('dailyRent'),
      'a plot of land was advertised by the night');
    assert.ok(await property(plain, { offer_type: 'dailyRent', offer_group: 'rent' }),
      'a villa by the night is a pair the catalogue lists, and it was refused');
  });

  test('an EDIT cannot move a row onto a pair a create could not have made', async () => {
    // A villa let by the night is a pair the catalogue lists. Moving the TYPE under it — and
    // only the type — makes it a plot of land let by the night, which is not.
    const id = await property(plain, { offer_type: 'dailyRent', offer_group: 'rent' });
    await assert.rejects(
      () => db.query(`UPDATE properties SET property_type = 'residentialLand' WHERE id = $1`, [id]),
      (e) => e.code === '23514' && e.constraint === 'property_offer_fits_type'
        && e.message.includes('residentialLand') && e.message.includes('dailyRent'),
      'the pair rule held on create and let go on edit');
    // The row is untouched, so the refusal was the trigger's and not a later constraint's.
    assert.equal((await db.query('SELECT property_type FROM properties WHERE id = $1', [id])).rows[0].property_type,
      'villa');
    // CONTROL: the same statement with a pair the catalogue DOES list goes through, so the
    // rejection above is the pair being wrong and not the update being refused in general.
    await db.query(`UPDATE properties SET property_type = 'apartment' WHERE id = $1`, [id]);
    assert.equal((await db.query('SELECT property_type FROM properties WHERE id = $1', [id])).rows[0].property_type,
      'apartment');
  });

  test('the ETL is exempt, because the old app had no such rule', async () => {
    assert.ok(
      await property(plain, { property_type: 'residentialLand', offer_type: 'dailyRent', offer_group: 'rent' }, 'etl'),
      'the load would stop on the first legacy pair the catalogue does not list');
  });

  test('and the catalogue it reads is not empty', async () => {
    // GREEN BY ABSENCE, ruled out: if `property_type_offers` were empty the trigger would
    // refuse everything and three of the assertions above would still pass.
    const { rows: [r] } = await db.query(
      `SELECT count(*) AS pairs, count(*) FILTER (WHERE type_key = 'villa') AS villa
         FROM property_type_offers`);
    assert.ok(Number(r.pairs) > 300, `only ${r.pairs} pairs in the catalogue`);
    assert.ok(Number(r.villa) > 5, `only ${r.villa} offers for a villa`);
  });
});
