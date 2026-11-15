// منصة مقاولون — 0457: a contractor's account holds no live project request, whoever writes it (the owner, 15 Nov 2026: «yes
// remove them and add a constraint for this»). 0369 refused only a signed-in caller, and the demo seed, which declares the
// loader, gave contractor guests projects. Now every session that says who it is is refused (a signed-in caller, the loader's
// declaration) but the loader bringing its own Firebase document over (legacy_key set), on both tables the fact lives in. A bare
// owner's session, a test's fixture, is not asked, as in 0369.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// No phone numbers: each account carries a legacy_phone tag (free text, as the loader keeps an old number it could not read),
// is found by id, and is cleaned up by the tag.
const TAG = 'p0457-';
const NAMES = { contractor: 'p0457 contractor', customer: 'p0457 customer', other: 'p0457 other customer',
  turning: 'p0457 turning', historian: 'p0457 historian', mover: 'p0457 mover' };
const REFUSED = ['42501', 'not_a_customer'];
const REFUSED_PROFILE = ['42501', 'holds_a_project'];
let db, app, ids = {}, city;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  // As the loader brings an account with no number it can read: outside it, an account signs up with a number it can prove.
  await etl(async () => {
    for (const [k, name] of Object.entries(NAMES))
      ids[k] = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
        [TAG + k, name])).rows[0].id;
  });
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [ids.contractor, ids.mover]);
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await etl(() => db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]));
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** As the owner: bare, unless wrapped in `etl` (the loader's declaration). */
const insert = (c, who, { key = null, removed = false } = {}) => c.query(
  `INSERT INTO requests (customer_id, slug, details, city_id, legacy_key, deleted_at)
   VALUES ($1, 'p0457-' || gen_random_uuid(), 'طلب تجربة', $2, $3, CASE WHEN $4::boolean THEN now() END) RETURNING id`,
  [who, city, key, removed]);
const appInsert = (who) => app.query(
  `INSERT INTO requests (customer_id, slug, details, city_id) VALUES ($1, 'p0457-' || gen_random_uuid(), 'طلب تجربة', $2) RETURNING id`,
  [who, city]);
const as = async (c, settings, run) => {
  await c.query('BEGIN');
  try {
    for (const [k, v] of Object.entries(settings)) await c.query('SELECT set_config($1, $2, true)', [k, v]);
    const r = await run(); await c.query('COMMIT'); return r;
  } catch (e) { await c.query('ROLLBACK'); throw e; }
};
function etl(run) { return as(db, { 'app.role': 'etl' }, run); }
const signedIn = (who, run) => as(app, { 'app.role': 'user', 'app.account_id': who }, run);
const refusalOf = (run) => run().then(() => null, (e) => [e.code, e.constraint]);
const live = async (who) => Number((await db.query(
  'SELECT count(*) FROM requests WHERE customer_id = $1 AND deleted_at IS NULL', [who])).rows[0].count);
const all = async (who) => Number((await db.query('SELECT count(*) FROM requests WHERE customer_id = $1', [who])).rows[0].count);
const profile = (who) => db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who]);
const ownProfile = (who) => signedIn(who, () => app.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who]));
const setRequest = (sql, params) => etl(() => db.query(sql, params));

describe('0457 a contractor\'s account holds no live project request', () => {
  test('a session that says who it is is refused a contractor\'s request: the loader\'s declaration without a Firebase document (the seed), and a signed-in contractor; nothing written', async () => {
    assert.deepEqual(await refusalOf(() => etl(() => insert(db, ids.contractor))), REFUSED,
      'the seed: the loader declared, but no Firebase document');
    assert.deepEqual(await refusalOf(() => signedIn(ids.contractor, () => appInsert(ids.contractor))), REFUSED,
      'a signed-in contractor (0369)');
    assert.equal(await all(ids.contractor), 0);
  });

  test('the loader brings a contractor\'s Firebase document over; a removed one may be written; a bare owner\'s fixture is not asked; a customer\'s is written from any session', async () => {
    await etl(() => insert(db, ids.contractor, { key: 'p0457-fb-a' }));
    await etl(() => insert(db, ids.contractor, { removed: true }));
    await insert(db, ids.contractor);
    assert.equal(await all(ids.contractor), 3);
    assert.equal(await live(ids.contractor), 2, 'CONTROL: the loader\'s document and the fixture are live, the removed one is not');
    await insert(db, ids.customer);
    await etl(() => insert(db, ids.customer));
    await signedIn(ids.customer, () => appInsert(ids.customer));
    assert.equal(await live(ids.customer), 3, 'CONTROL: a customer\'s request did not land');
  });

  test('a request is not handed to a contractor, nor put back while one holds it; its poster still edits and withdraws it', async () => {
    const { rows: [{ id: mine }] } = await insert(db, ids.other);
    assert.deepEqual(await refusalOf(() => setRequest('UPDATE requests SET customer_id = $2 WHERE id = $1', [mine, ids.contractor])),
      REFUSED, 'handed to a contractor');
    await setRequest('UPDATE requests SET customer_id = $2 WHERE id = $1', [mine, ids.customer]);
    assert.equal(await live(ids.customer), 4, 'CONTROL: handed to another customer');

    // a fixture's live request of a contractor: an edit names neither column, and a write that names both but changes neither
    // hands nothing over; withdrawn, it is not put back
    const { rows: [{ id: fx }] } = await insert(db, ids.contractor);
    await setRequest("UPDATE requests SET details = 'طلب تجربة معدل' WHERE id = $1", [fx]);
    await setRequest('UPDATE requests SET customer_id = customer_id, deleted_at = deleted_at WHERE id = $1', [fx]);
    await setRequest('UPDATE requests SET deleted_at = now() WHERE id = $1', [fx]);
    assert.deepEqual(await refusalOf(() => setRequest('UPDATE requests SET deleted_at = NULL WHERE id = $1', [fx])), REFUSED,
      'put back, and it is no Firebase document');
    // the loader's own Firebase document comes back as it was
    const { rows: [{ id: old }] } = await etl(() => insert(db, ids.contractor, { key: 'p0457-fb-b' }));
    await setRequest('UPDATE requests SET deleted_at = now() WHERE id = $1', [old]);
    await setRequest('UPDATE requests SET deleted_at = NULL WHERE id = $1', [old]);
    assert.equal(await live(ids.contractor), 3, 'CONTROL: the two documents and the first fixture, not the withdrawn one');
  });

  test('an account holding a live request is not made a contractor\'s; once it holds none, it is; the loader may while all it holds is Firebase history', async () => {
    const { rows: [{ id: t1 }] } = await insert(db, ids.turning);
    assert.deepEqual(await refusalOf(() => ownProfile(ids.turning)), REFUSED_PROFILE, 'a signed-in caller');
    assert.deepEqual(await refusalOf(() => etl(() => profile(ids.turning))), REFUSED_PROFILE,
      'the loader declared, a request that is no Firebase document');
    await setRequest('UPDATE requests SET deleted_at = now() WHERE id = $1', [t1]);
    await ownProfile(ids.turning);

    await etl(() => insert(db, ids.historian, { key: 'p0457-fb-c' }));
    assert.deepEqual(await refusalOf(() => ownProfile(ids.historian)), REFUSED_PROFILE, 'a signed-in caller, its request history');
    await etl(() => profile(ids.historian));
    // a write that names the account but moves nothing makes no new contractor (this one holds a fixture's live request)
    await etl(() => db.query('UPDATE contractor_profiles SET account_id = account_id WHERE account_id = $1', [ids.contractor]));
    // a profile moved onto an account that holds a live request (the customer's, from the tests above)
    assert.ok(await live(ids.customer) > 0, 'CONTROL: the customer holds a live request');
    assert.deepEqual(await refusalOf(() => etl(() => db.query('UPDATE contractor_profiles SET account_id = $2 WHERE account_id = $1',
      [ids.mover, ids.customer]))), REFUSED_PROFILE, 'moved onto a customer');
    // and a bare owner's session is not asked, as on the requests side
    await insert(db, ids.other);
    await profile(ids.other);
    const profiles = (await db.query('SELECT account_id FROM contractor_profiles WHERE account_id = ANY($1) ORDER BY account_id',
      [[ids.turning, ids.historian, ids.mover, ids.other, ids.customer]])).rows.map((r) => r.account_id);
    assert.deepEqual(profiles, [ids.turning, ids.historian, ids.mover, ids.other].sort());
  });
});
