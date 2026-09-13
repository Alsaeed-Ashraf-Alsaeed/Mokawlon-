// منصة مقاولون — G5's SQL and its resolution, against a real schema.
//
// The unit suite covers the spec filter's logic against a fabricated catalogue.
// What only a database can answer: that every column the statement names exists
// and the app role may read it, that `slug_resolve` is reachable and returns
// what this route expects, and that the second look at `properties_live` refuses
// a legacy address whose destination is no longer live.
//
// FIXTURE NUMBERS ARE LITERALS AND ARE DECLARED, and different from every other
// db test's: `node --test` runs files in parallel.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  resolveProperty, propertyById, loadSpecCatalogue, resetSpecCatalogue, filterSpecs,
} from '../src/property-detail.ts';
import { describeRejection } from '../src/health.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';
const OWNER = '+966590006001';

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
  console.log(`NO DATABASE — G5's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("G5's statements are valid against the schema they describe", () => {
  test('every column the body names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // A uuid that resolves to nothing still plans the statement, which is the
    // point: a renamed `national_address`, a dropped `rights_notes` or an
    // `ad_license_expiry` that moved is 42703 here and green everywhere else.
    resetSpecCatalogue();
    const gone = await propertyById(via(pool!), '01890a5d-ac96-774b-bcce-ffffffffff01');
    assert.equal(gone, null);
  });

  test('slug_resolve is reachable by the app role, with the property target', async (t) => {
    if (needDb(t)) return;
    // `slug_resolve` is SECURITY DEFINER over a table no role may read, so
    // "the app can call it" is a grant claim a unit test cannot make. An
    // address that matches nothing returns NULL rather than raising.
    const hit = await resolveProperty(via(pool!), 'an-address-that-matches-nothing');
    assert.equal(hit, null);
  });

  test('and the real catalogue has the shape the filter assumes', async (t) => {
    if (needDb(t)) return;
    // The unit suite feeds `filterSpecs` a fabricated catalogue. This asserts
    // the real one is the same shape — a villa has typed keys, and the kinds
    // are the six the filter switches on. A seventh kind added to `spec_fields`
    // would silently drop every value carrying it, so it must red here.
    resetSpecCatalogue();
    const cat = await loadSpecCatalogue(via(pool!));
    const villa = cat.get('villa');
    assert.ok(villa && villa.size > 5, `villa has ${villa?.size ?? 0} declared spec keys`);

    const { rows } = await pool!.query(
      `SELECT DISTINCT kind FROM spec_fields WHERE catalogue = 'property' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => String(r.kind)).sort(),
      ['boolean', 'choice', 'decimal', 'integer', 'multiChoice', 'text'],
      'a spec kind the filter does not switch on drops every value carrying it');
  });
});

describe('a legacy address is checked against the view, not just the redirect table', () => {
  let client: pg.Client | null = null;
  let liveId = '', deadId = '';

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-g5') RETURNING id`,
      [OWNER]);
    const make = async (slug: string) => {
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, price, specs, ad_license_number,
                                 ad_license_expiry, contact_phone, expires_at)
         VALUES ($1,$2,'فيلا للبيع بحي الملقا','villa','sale','sale', 2500000,
                 $3::jsonb, '7200012345', '2027-01-01', '+966500000000',
                 now() + interval '60 days') RETURNING id`,
        [own.id, slug, JSON.stringify({ bathrooms: 4, callMe: '+9665XXXXXXXX' })]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`,
        [p.id]);
      await client!.query(
        `UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
      return p.id as string;
    };
    liveId = await make('g5-live');
    deadId = await make('g5-dead');
    // The dead one is taken off the board the way a real one would be, WITHOUT
    // removing its redirect: that is the state the second look exists for.
    await client.query(`UPDATE properties SET is_active = false WHERE id = $1`, [deadId]);
    await client.query(
      `INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES
         ('property','g5-old-live',$1), ('property','g5-old-dead',$2)`,
      [liveId, deadId]);
  });
  after(async () => {
    if (client) { await client.query('ROLLBACK'); await client.end(); }
  });

  test('a canonical slug serves the body and is not a redirect', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveProperty(via(client!), 'g5-live');
    assert.equal(hit?.matchedBy, 'slug');
    assert.equal(hit?.id, liveId);
  });

  test('a uuid resolves, and wants a redirect rather than a body', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveProperty(via(client!), liveId);
    assert.equal(hit?.matchedBy, 'id');
  });

  test('a legacy address for a LIVE property resolves to it', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveProperty(via(client!), 'g5-old-live');
    assert.equal(hit?.matchedBy, 'legacy');
    assert.equal(hit?.id, liveId);
    assert.equal(hit?.slug, 'g5-live', 'the redirect has nowhere to point');
  });

  test('AND ONE FOR A PROPERTY NO LONGER LIVE IS 404, NOT A REDIRECT', async (t) => {
    if (needDb(t)) return;
    // The redirect table still holds the row — `slug_resolve` finds it — and the
    // view declines the destination. Without the second look this would 301 to a
    // page that itself 404s. The control below proves the address really is in
    // the table, so this null is a refusal rather than a miss.
    const { rows } = await client!.query(
      "SELECT slug_resolve('property'::notification_target, 'g5-old-dead') AS id");
    assert.equal(String(rows[0].id), deadId,
      'the redirect row is absent, so the refusal below proves nothing');
    assert.equal(await resolveProperty(via(client!), 'g5-old-dead'), null);
  });

  test('the body filters specs against the REAL catalogue', async (t) => {
    if (needDb(t)) return;
    // The fixture stores an injected `callMe` alongside a real `bathrooms`.
    // `villa` declares `bathrooms` and does not declare `callMe`.
    resetSpecCatalogue();
    const body = (await propertyById(via(client!), liveId))!;
    assert.equal(body.specs.callMe, undefined,
      'an injected spec key reached the page through the real catalogue');
    assert.equal(body.specs.bathrooms, 4,
      'the real spec was dropped too, so the check above proves nothing');
    // And the endpoint carries what the board does not.
    assert.equal(body.contactPhone, '+966500000000');
    assert.equal(body.images.length, 3, 'images come back in ordinal order');
  });
});
