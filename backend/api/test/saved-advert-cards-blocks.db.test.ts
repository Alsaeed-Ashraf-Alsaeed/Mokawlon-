// منصة مقاولون — RBC-a (rev11's FEATURE REVIEW 15) against the schema: the website's saved properties and listings leave
// out an advert whose advertiser the visitor blocked, as its saved projects leave out a blocked customer's (W-8h). A
// block made from an advert's page says «لن يظهر في محفوظاتك» of the advert on the page. The site reads the cards as
// nobody and hands core the visitor's blocked accounts (M1, read as the visitor), so what is tested is the statement the
// site issues, as the app role, with those accounts; and the column's premise — `owner_id` is NOT NULL on both, which is
// what lets `<> ALL` keep every advert of an owner not named.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listingCardsByIds, propertyCardsByIds } from '../../core/src/saved-cards.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Built at runtime in the invented +96650000 range, so no phone-shaped digits sit in this file: two advertisers.
const PH = (n: number) => `+96650000${7350 + n}`;
const C = PH(1), D = PH(2);
const PHONES = [C, D];
const who: Record<'c' | 'd', string> = { c: '', d: '' };
/** Each advertiser's live property and live listing. */
const AD: Record<'cProperty' | 'dProperty' | 'cListing' | 'dListing', string> = { cProperty: '', dProperty: '', cListing: '', dListing: '' };

async function clean(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    const mine = '(SELECT id FROM accounts WHERE phone = ANY($1))';
    await owner!.query(`DELETE FROM properties WHERE owner_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM listings WHERE owner_id IN ${mine}`, [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

/** A property made live as the board reads it: the photo floor, a licence, approved. */
async function property(by: string, key: string): Promise<string> {
  await owner!.query('BEGIN');
  try {
    const id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                               ad_license_number, ad_license_expiry, contact_phone, expires_at)
       VALUES ($1, $2, 'شقة للبيع', 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb,
               '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), NULL, now() + interval '60 days') RETURNING id`,
      [by, `rbc-a-${process.pid}-${key}`])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
    await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [id]);
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

/** A listing and its photo in one transaction (a listing with none is refused at commit), then approved. */
async function listing(by: string, key: string): Promise<string> {
  await owner!.query('BEGIN');
  try {
    const id = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
       VALUES ($1, $2, 'إسمنت', 'cement', 'sale', 'sale', 1) RETURNING id`, [by, `rbc-a-${process.pid}-${key}`])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [id]);
    await owner!.query('COMMIT');
    await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [id]);
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    for (const [k, phone] of [['c', C], ['d', D]] as const) {
      who[k] = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
        [phone, k === 'c' ? 'معلن محجوب' : 'معلن آخر'])).rows[0].id as string;
    }
    AD.cProperty = await property(who.c, 'cp'); AD.dProperty = await property(who.d, 'dp');
    AD.cListing = await listing(who.c, 'cl'); AD.dListing = await listing(who.d, 'dl');
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

/** Both lists' cards, read as the site reads them: the app role, as nobody, in the ids' order; named by this file. */
async function cards(blocked: string[]): Promise<{ properties: string[]; listings: string[] }> {
  const db = { query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await pool!.query(sql, params as unknown[])).rows as Record<string, unknown>[] }) };
  const name = (id: string) => (Object.keys(AD) as (keyof typeof AD)[]).find((k) => AD[k] === id) ?? id;
  return {
    properties: (await propertyCardsByIds(db, [AD.cProperty, AD.dProperty], blocked)).map((c) => name(c.id)),
    listings: (await listingCardsByIds(db, [AD.cListing, AD.dListing], blocked)).map((c) => name(c.id)),
  };
}

describe('RBC-a: a saved property or listing whose advertiser the visitor blocked is not drawn', () => {
  test('C blocked: C\'s property and listing left out, D\'s drawn; D blocked: the other way round; both: none', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await cards([who.c]), { properties: ['dProperty'], listings: ['dListing'] });
    assert.deepEqual(await cards([who.d]), { properties: ['cProperty'], listings: ['cListing'] });
    assert.deepEqual(await cards([who.c, who.d]), { properties: [], listings: [] });
  });

  test('THE CONTROL: nobody blocked, or an account that advertised none of them — all four, in the order saved', async (t) => {
    if (needDb(t)) return;
    const all = { properties: ['cProperty', 'dProperty'], listings: ['cListing', 'dListing'] };
    assert.deepEqual(await cards([]), all);
    assert.deepEqual(await cards(['01890a5d-ac96-774b-bcce-ffffffffff09']), all);
  });

  test('the premise of `<> ALL`: properties.owner_id and listings.owner_id are NOT NULL, so no advert can fall out unnamed', async (t) => {
    if (needDb(t)) return;
    const { rows } = await owner!.query(
      `SELECT attrelid::regclass::text AS t, attnotnull FROM pg_attribute
        WHERE attrelid IN ('properties'::regclass, 'listings'::regclass) AND attname = 'owner_id' ORDER BY 1`);
    assert.deepEqual(rows, [{ t: 'listings', attnotnull: true }, { t: 'properties', attnotnull: true }]);
  });
});
