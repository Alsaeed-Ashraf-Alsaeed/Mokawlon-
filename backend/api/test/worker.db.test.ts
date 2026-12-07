// منصة مقاولون — the worker's sweeps against the database, as the worker role (18a).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { assertWorkerRole, runSweeps } from '../src/worker.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { myListing, myListings } from '../../core/src/listing-write.ts';
import { myProperties, myProperty } from '../../core/src/property-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let worker: pg.Pool | null = null, app: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const LANDLORD = '+966552170057';
const SUSPENDED = '+966552170058';
const GONE_OWNER = '+966552170059';
const CITY = 14, REGION = 1;

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[LANDLORD, SUSPENDED, GONE_OWNER]]);
}
before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    app = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await worker.query('SELECT 1');
    await clean();
  } catch (err) {
    worker = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && worker) await clean(); } finally { await worker?.end(); await app?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (worker) return false;
  t.skip(`no database: ${why}`); return true;
}

/**
 * An approved property whose ad licence lapsed, with its three photos, committed together.
 *
 * Created on a LIVE licence and aged afterwards, because 0247 refuses an insert on a licence
 * that is already spent — an advertisement cannot be created on one. A lapsed advertisement
 * is still a real state, and this is how one comes about: time passes. The ageing happens
 * before the approval, so the content-edit reset it causes is overwritten by it.
 */
async function lapsedProperty(ownerId: string, title: string): Promise<string> {
  await owner!.query('BEGIN');
  try {
    const id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id,
                               price, area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'villa', 'sale', 'sale', $4, $5, 2500000, 400, '7200012345',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 365) RETURNING id`,
      [ownerId, `worker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title, CITY, REGION])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query(
      `UPDATE properties SET ad_license_expiry = '2019-06-01' WHERE id = $1`, [id]);
    await owner!.query('COMMIT');
    await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '60 days' WHERE id = $1`, [id]);
    // THE FIXTURE IS ONLY A FIXTURE IF IT IS THE ROW THE TEST MEANS. The ageing UPDATE above
    // is a content edit and resets `status` to pending; the approval after it puts that back.
    // If either half ever stops working, this row would be pending — and a sweep test on a
    // pending advertisement measures nothing, quietly.
    const row = (await owner!.query(
      `SELECT status::text AS status, is_active,
              ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date AS lapsed
         FROM properties WHERE id = $1`, [id])).rows[0];
    assert.equal(row.status, 'approved', 'the fixture is not approved, so the sweep has nothing to retire');
    assert.equal(row.is_active, true, 'the fixture is already off the board');
    assert.equal(row.lapsed, true, 'the fixture\'s licence has not lapsed, so this measures nothing');
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

describe('the worker, as the worker role', () => {
  test('it starts only as the worker: the app login and the owner login are refused', async (t) => {
    if (needDb(t)) return;
    await assertWorkerRole(worker!);
    await assert.rejects(() => assertWorkerRole(app!), /not mokawlon_app/);
    await assert.rejects(() => assertWorkerRole(owner!), /not mokawlon_owner/);
  });

  test('a lapsed licence: off the board, and the owner told — in Firebase\'s words, once', async (t) => {
    if (needDb(t)) return;
    const landlord = (await owner!.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مالك', true) RETURNING id`, [LANDLORD])).rows[0].id;
    const id = await lapsedProperty(landlord, 'فيلا للبيع بحي الملقا');
    const round = await runSweeps(worker!);
    for (const [name, v] of Object.entries(round)) assert.equal(typeof v, 'number', `${name} failed: ${JSON.stringify(v)}`);
    assert.ok((round.property_licence_sweep as number) >= 1);
    const p = (await owner!.query('SELECT is_active, licence_retired_at IS NOT NULL AS retired FROM properties WHERE id = $1', [id])).rows[0];
    assert.deepEqual(p, { is_active: false, retired: true });
    const told = (await owner!.query(
      `SELECT type::text, title, body, target_type::text, target_id, by_system FROM notifications WHERE account_id = $1`, [landlord])).rows;
    assert.equal(told.length, 1);
    assert.deepEqual(told[0], {
      type: 'system', title: 'انتهى ترخيص إعلانك العقاري',
      // 0484 (the owner, 18 Nov 2026), 0549 (legal issue 6, 7 Dec 2026): hidden for its licence; a published advertisement is not
      // edited, so the remedy is a new licence on a new advertisement.
      body: 'إعلان «فيلا للبيع بحي الملقا» مخفي لانتهاء ترخيص الإعلان. الإعلان العقاري لا يُعدَّل بعد نشره، فأصدر ترخيصًا جديدًا من منصة '
        + 'الهيئة العامة للعقار، ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به.',
      target_type: 'property', target_id: id, by_system: true,
    });
    // A second round retires nothing and tells nobody again.
    await runSweeps(worker!);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM notifications WHERE account_id = $1', [landlord])).rows[0].count), 1);
  });

  test('a DELETED owner\'s lapsed property is retired, and nobody is told — no notice, no push queued (0227)', async (t) => {
    if (needDb(t)) return;
    const gone = (await owner!.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'محذوف', true) RETURNING id`, [GONE_OWNER])).rows[0].id;
    const id = await lapsedProperty(gone, 'شقة للبيع في حي النرجس');
    await owner!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    await runSweeps(worker!);
    assert.equal((await owner!.query('SELECT is_active FROM properties WHERE id = $1', [id])).rows[0].is_active, false);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM notifications WHERE account_id = $1', [gone])).rows[0].count), 0);
  });

  test('a suspension whose date passed ends, and a sign-in past its ninety days is marked expired', async (t) => {
    if (needDb(t)) return;
    const s = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary, suspended_at, suspended_until, suspension_reason)
       VALUES ($1, 'موقوف', true, now() - interval '8 days', now() - interval '1 hour', 'اختبار') RETURNING id`, [SUSPENDED])).rows[0].id;
    const sid = (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, created_at, expires_at)
       VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() - interval '91 days', now() - interval '1 day') RETURNING id`, [s])).rows[0].id;
    await runSweeps(worker!);
    const a = (await owner!.query('SELECT suspended_at, suspended_until FROM accounts WHERE id = $1', [s])).rows[0];
    assert.deepEqual(a, { suspended_at: null, suspended_until: null });
    assert.equal(Number((await owner!.query(`SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'انتهى إيقاف حسابك'`, [s])).rows[0].count), 1);
    assert.equal((await owner!.query('SELECT revoked_reason FROM sessions WHERE id = $1', [sid])).rows[0].revoked_reason, 'expired');
  });

  test('the new sweep is the worker\'s alone', async (t) => {
    if (needDb(t)) return;
    const c = await app!.connect();
    try { await assert.rejects(() => c.query('SELECT property_licence_sweep(1)'), (e: { code?: string }) => e.code === '42501'); }
    finally { c.release(); }
  });
});

/**
 * WHAT THE SWEEPS LEAVE FOR THE OWNER'S OWN READS (rev11, PILL-SIBLINGS, 1 Nov 2026). `is_active` has two writers — the
 * owner's pause and these sweeps — and the site's labels, read pause-first, named every swept advert the owner's pause.
 * The labels now read the run and the licence first, and their tests label the row this test holds the sweep to:
 * swept-rows.json, read here and by sellerStatus.test.ts and propertyDetail.test.ts, so the row a label is tested on is
 * the one the sweep writes, through the read the site makes (core's myListings/myListing, myProperties/myProperty).
 */
describe('the swept rows, as their owner reads them', () => {
  const SWEPT = JSON.parse(readFileSync(new URL('./fixtures/swept-rows.json', import.meta.url), 'utf8')) as {
    listing: { status: string; dealStatus: string; isActive: boolean };
    property: { status: string; dealStatus: string; isActive: boolean; licenceLapsed: boolean };
  };
  const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k]]));

  test('an ended listing and a lapsed property: switched off, still approved and available, the end past', async (t) => {
    if (needDb(t)) return;
    await clean();
    const landlord = (await owner!.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مالك', true) RETURNING id`, [LANDLORD])).rows[0].id as string;
    const sessionId = (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [landlord])).rows[0].id as string;
    // The listing and its photo in one transaction: a listing with none is refused at commit.
    await owner!.query('BEGIN');
    let lid: string;
    try {
      lid = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
         VALUES ($1, $2, 'خلاطة خرسانة', 'cement', 'sale', 'sale', 1) RETURNING id`, [landlord, `worker-swept-${process.pid}`])).rows[0].id as string;
      await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [lid]);
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() - interval '1 minute' WHERE id = $1`, [lid]);
    const pid = await lapsedProperty(landlord, 'فيلا للبيع بحي الياسمين');
    const read = () => withActor(app!, { role: 'user', accountId: landlord, sessionId }, async (tx) => ({
      list: (await myListings(tx, { limit: 50 })).items.find((m) => m.id === lid), one: await myListing(tx, lid),
      props: (await myProperties(tx, { limit: 50 })).items.find((m) => m.id === pid), prop: await myProperty(tx, pid),
    }));
    // The control: before the sweep both are switched on, so it is the sweep that switches them off.
    const before = await read();
    assert.deepEqual([before.list?.isActive, before.one?.isActive, before.props?.isActive, before.prop?.isActive], [true, true, true, true]);
    await runSweeps(worker!);
    const after = await read();
    const L = Object.keys(SWEPT.listing), P = Object.keys(SWEPT.property);
    for (const [where, row] of [['myListings', after.list], ['myListing', after.one]] as const) {
      assert.ok(row, `${where}: the owner cannot read their swept listing`);
      assert.deepEqual(pick(row as never, L), SWEPT.listing, where);
      assert.ok(Date.parse(String(row!.expiresAt)) <= Date.now(), `${where}: the run's end is not past (${row!.expiresAt})`);
    }
    for (const [where, row] of [['myProperties', after.props], ['myProperty', after.prop]] as const) {
      assert.ok(row, `${where}: the owner cannot read their swept property`);
      assert.deepEqual(pick(row as never, P), SWEPT.property, where);
    }
  });
});
