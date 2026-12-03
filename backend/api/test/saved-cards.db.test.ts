// منصة مقاولون — the saved lists' cards by id (W-2w), against the schema they read.
//
// The unit suite proves what the four statements ASK FOR. It cannot prove they are valid SQL against each view, that
// the app role may run them (a view's column renamed, or a grant missing, is 42703 or 42501 here and green
// everywhere else), or that `array_position` keeps the order of the ids over rows that exist.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  contractorCardsByIds, listingCardsByIds, propertyCardsByIds, requestCardsByIds,
} from '../../core/src/saved-cards.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and in no other file of this suite: the accounts' phone is
// unique, and a second file inserting it in its own open transaction would wait on this one.
const OWNER = '+966550000901';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null;
    why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(`these tests certify the app role's access, connected as '${who}'`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — the saved cards' SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe('the four statements are valid against their views, and the app role may run them', () => {
  test('each plans and executes over ids that name nothing', async (t) => {
    if (needDb(t)) return;
    // Ids that resolve to nothing still PLAN the statement, which is the point: every column of the board's list, the
    // lateral subqueries and the view itself are checked, as the role the website and the API read with.
    const none = ['01890a5d-ac96-774b-bcce-ffffffffff01', '01890a5d-ac96-774b-bcce-ffffffffff02'];
    assert.deepEqual(await contractorCardsByIds(via(pool!), none), []);
    assert.deepEqual(await requestCardsByIds(via(pool!), none), []);
    assert.deepEqual(await propertyCardsByIds(via(pool!), none), []);
    assert.deepEqual(await listingCardsByIds(via(pool!), none), []);
  });
});

describe('over rows that exist: the order of the ids, and only what the view admits', () => {
  let client: pg.Client | null = null;
  let first = '', second = '', third = '', paused = '';

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-w2w') RETURNING id`, [OWNER]);
    // As property-related.db.test.ts writes a live advert: pending, its photos, then approved with the triggers on.
    let n = 0;
    const make = async () => {
      n += 1;
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, city_id, price, specs, ad_license_number,
                                 ad_license_expiry, contact_phone, expires_at)
         VALUES ($1,$2,'فيلا للبيع بحي الملقا','villa','sale','sale',3, 2500000,
                 '{}'::jsonb, '7200012345', '2030-12-31', '+966500000000',
                 now() + interval '60 days') RETURNING id`,
        [own.id, `w2w-fixture-${n}`]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp')`,
        [p.id]);
      await client!.query(`UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
      return p.id as string;
    };
    first = await make(); second = await make(); third = await make(); paused = await make();
    // Off properties_live, as a paused advert is: its page answers not found, so its saved card is not drawn.
    await client.query(`UPDATE properties SET is_active = false WHERE id = $1`, [paused]);
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  test('the cards come back in the order of the ids given, not the board\'s', async (t) => {
    if (needDb(t)) return;
    const got = (await propertyCardsByIds(via(client!), [second, third, first])).map((p) => p.id);
    assert.deepEqual(got, [second, third, first]);
    // The control: another order of the same ids comes back in that order, so the first was not the table's.
    const back = (await propertyCardsByIds(via(client!), [first, third, second])).map((p) => p.id);
    assert.deepEqual(back, [first, third, second]);
  });

  test('a paused advert, an id that names nothing, a repeat and a foreign shape are left out', async (t) => {
    if (needDb(t)) return;
    const got = (await propertyCardsByIds(via(client!), [
      third, paused, '01890a5d-ac96-774b-bcce-ffffffffff09', third, 'w2w-fixture-1', first,
    ])).map((p) => p.id);
    assert.deepEqual(got, [third, first]);
  });

  test('a card is the board\'s card: its cover is the first photo, and the contact number is not on it', async (t) => {
    if (needDb(t)) return;
    const [card] = await propertyCardsByIds(via(client!), [first]);
    assert.equal(card.coverImage, 'https://x/1.webp');
    assert.equal(card.slug, 'w2w-fixture-1');
    const raw = card as unknown as Record<string, unknown>;
    for (const gone of ['contactPhone', 'ownerId', 'nationalAddress', 'locationUrl']) {
      assert.equal(raw[gone], undefined, `the saved card published ${gone}`);
    }
  });
});
