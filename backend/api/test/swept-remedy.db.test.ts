// منصة مقاولون — the remedy an ended advertisement's notice prints, run from the row the worker's sweep leaves (PS-1,
// rev11, PILL-SIBLINGS POST-PUSH; 0350).
//
// The goods notice says «… عدّله وأعد إرساله ليُعرض من جديد.» and the licence sweep's says «… حدّث رقم الترخيص وتاريخه
// في الإعلان ليعود للنشر.». Both remedies are an edit and an approval, and both run on a row the sweep has switched
// off: on this backend every ended listing is swept within one interval. Before 0350 the approval wrote the status and
// the run and never `is_active`, so the advertisement came back approved and on no board, and its owner was told
// «ظاهر الآن». Every step here goes through the real door: core's edit and decision as the owner and an elevated
// moderator, `runSweeps` as the worker role. And each arm reads the board, then the notice, and holds them to agree.
//
// A PROPERTY IS NOT EDITED ONCE PUBLISHED (legal issue 6; the owner, 7 Dec 2026: «the add can't be edited after publsihg … editing is
// not allowed due to regulations», «but they can delete and make a new one»; REGA's Art. 8(9)). So its notices now print «احذفه وأضف
// إعلانًا جديدًا» (0549), and the owner's own edit of an approved one is refused (`property_published`), which each property arm
// below asserts first. The approval's switch-on logic these arms hold (0350, 0361, 0362) is still reached, by the one path left to a
// published advertisement: a moderator takes it down (`rejected`, which changes nothing else of the row), its owner fixes it through
// the real door, and a moderator approves it.
import { test, describe, before, after } from 'node:test';
import { adCheck } from './rega-checks.ts';
import assert from 'node:assert/strict';
import pg from 'pg';
import { runSweeps } from '../src/worker.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { decideListing, editListing, setAvailability } from '../../core/src/listing-write.ts';
import { decideProperty, editProperty, setPropertyFlags } from '../../core/src/property-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let worker: pg.Pool | null = null, app: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170350';
const MODERATOR = '+966552170351';
const CITY = 14, REGION = 1;
let A = { id: '', sessionId: '' }, M = { id: '', sessionId: '' };

async function account(phone: string, name: string): Promise<{ id: string; sessionId: string }> {
  const id = (await owner!.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id as string;
  const sessionId = (await owner!.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [id])).rows[0].id as string;
  return { id, sessionId };
}
const clean = () => owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, MODERATOR]]);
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
    A = await account(SELLER, 'بائع');
    M = await account(MODERATOR, 'مشرف');
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [M.id]);
    await owner.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`, [M.id, M.sessionId]);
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

const asSeller = <T>(f: (tx: never) => Promise<T>) => withActor(app!, { role: 'user', accountId: A.id, sessionId: A.sessionId }, f as never);
const asModerator = <T>(f: (tx: never) => Promise<T>) => withActor(app!, { role: 'moderator', accountId: M.id, sessionId: M.sessionId }, f as never);
const tag = () => `ps1-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** An approved listing, its run either over (a minute ago) or still going (a month ahead). */
async function approvedListing(t: string, runEnded: boolean): Promise<string> {
  await owner!.query('BEGIN');
  const id = (await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
    VALUES ($1, $2, 'خلاطة خرسانة', 'cement', 'sale', 'sale', 'كيس', 1) RETURNING id`, [A.id, t])).rows[0].id as string;
  await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)`, [id, `https://x/${t}.webp`]);
  await owner!.query('COMMIT');
  await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + $2::interval WHERE id = $1`,
    [id, runEnded ? '-1 minute' : '30 days']);
  return id;
}
/** An approved property whose licence lapsed: made live, aged, approved (worker.db.test.ts's lapsedProperty). */
async function lapsedProperty(t: string): Promise<string> {
  await owner!.query('BEGIN');
  const id = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id,
      price, area, ad_license_number, ad_license_expiry)
    VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', $3, $4, 2500000, 400, '7200012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + 365)
    RETURNING id`, [A.id, t, CITY, REGION])).rows[0].id as string;
  await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, 1, $2), ($1, 2, $3), ($1, 3, $4)`,
    [id, `https://x/${t}1.webp`, `https://x/${t}2.webp`, `https://x/${t}3.webp`]);
  await owner!.query(`UPDATE properties SET ad_license_expiry = '2019-06-01' WHERE id = $1`, [id]);
  await owner!.query('COMMIT');
  await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '60 days' WHERE id = $1`, [id]);
  return id;
}
const listingDraft = (t: string) => ({ title: 'خلاطة خرسانة محدثة', categoryKey: 'cement', offerType: 'sale', unitKey: 'كيس', quantity: 1, photos: [{ keep: `https://x/${t}.webp` }] });
// 0484: the remedy is a licence checked at REGA (its own number, for this type and city), named in the edit.
const propertyDraft = async (t: string) => ({ title: 'فيلا للبيع محدثة', propertyType: 'villa', offerType: 'sale', cityId: CITY, price: 2500000, area: 400,
  ...(await adCheck(owner!, A.id, { cityId: CITY })), photos: [1, 2, 3].map((n) => ({ keep: `https://x/${t}${n}.webp` })) });

const listingRow = async (id: string) => (await owner!.query(`SELECT status::text AS status, is_active,
  EXISTS (SELECT 1 FROM listings_live v WHERE v.id = l.id) AS on_board FROM listings l WHERE id = $1`, [id])).rows[0];
const propertyRow = async (id: string) => (await owner!.query(`SELECT status::text AS status, is_active,
  licence_retired_at IS NOT NULL AS retired, licence_retired_expiry IS NOT NULL AS retired_expiry,
  EXISTS (SELECT 1 FROM properties_live v WHERE v.id = p.id) AS on_board FROM properties p WHERE id = $1`, [id])).rows[0];
/** The last decision notice the seller was given about this advertisement. */
const told = async (id: string) => (await owner!.query(`SELECT title, body FROM notifications
  WHERE account_id = $1 AND target_id = $2 AND type = 'moderation' ORDER BY created_at DESC LIMIT 1`, [A.id, id])).rows[0];

async function editAndApproveListing(id: string, t: string): Promise<void> {
  assert.deepEqual(await asSeller((tx) => editListing(tx, id, listingDraft(t) as never)), { outcome: 'saved', status: 'pending' });
  assert.equal(await asModerator((tx) => decideListing(tx, id, 'approved', null, 30)), 'decided');
}
/**
 * A published property's way back to review (legal issue 6): the owner's own edit is refused, a moderator takes it down, and the
 * owner's edit of the taken-down advertisement goes through and sends it for review.
 */
async function takeDownAndEditProperty(id: string, t: string): Promise<void> {
  assert.deepEqual(await asSeller(async (tx) => editProperty(tx, id, (await propertyDraft(t)) as never)), { outcome: 'property_published' },
    'a published advertisement is not edited by its owner');
  assert.equal(await asModerator((tx) => decideProperty(tx, id, 'rejected', 'يحتاج إلى تصحيح', 60)), 'decided');
  assert.deepEqual(await asSeller(async (tx) => editProperty(tx, id, (await propertyDraft(t)) as never)), { outcome: 'saved', status: 'pending' });
}
async function editAndApproveProperty(id: string, t: string): Promise<void> {
  await takeDownAndEditProperty(id, t);
  assert.equal(await asModerator((tx) => decideProperty(tx, id, 'approved', null, 60)), 'decided');
}

const LIVE_LISTING = { title: 'تم نشر عرضك في السوق', body: 'عرضك "خلاطة خرسانة محدثة" ظاهر الآن في سوق المواد والمعدات' };
const LIVE_PROPERTY = { title: 'تم نشر إعلانك العقاري', body: 'إعلانك "فيلا للبيع محدثة" ظاهر الآن في قسم العقارات' };

describe('an ended goods listing comes back by the remedy its notice prints', () => {
  test('SWEPT: run over, the sweep, an edit, an approval → on the board, and told so', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await approvedListing(k, true);
    await runSweeps(worker!);
    assert.deepEqual(await listingRow(id), { status: 'approved', is_active: false, on_board: false }, 'the sweep did not switch it off');
    await editAndApproveListing(id, k);
    assert.deepEqual(await listingRow(id), { status: 'approved', is_active: true, on_board: true });
    assert.deepEqual(await told(id), LIVE_LISTING);
  });

  test('CONTROL, UNSWEPT: the same steps with no sweep → on the board, as before 0350', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await approvedListing(k, true);
    assert.equal((await listingRow(id)).is_active, true);
    await editAndApproveListing(id, k);
    assert.deepEqual(await listingRow(id), { status: 'approved', is_active: true, on_board: true });
    assert.deepEqual(await told(id), LIVE_LISTING);
  });

  test('a pause in mid-run stays a pause, and the notice says so where it said «ظاهر الآن»', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await approvedListing(k, false);
    await asSeller((tx) => setAvailability(tx, id, { isActive: false }));
    await runSweeps(worker!);
    await editAndApproveListing(id, k);
    assert.deepEqual(await listingRow(id), { status: 'approved', is_active: false, on_board: false });
    assert.deepEqual(await told(id), {
      title: 'تم اعتماد عرضك',
      body: 'عرضك "خلاطة خرسانة محدثة" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في سوق المواد والمعدات',
    });
  });
});

describe('a property retired for its licence comes back after a takedown, its owner\'s fix and an approval', () => {
  test('SWEPT: licence lapsed, the sweep, a takedown, an edit renewing it, an approval → on the board, the retirement cleared, and told so', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await lapsedProperty(k);
    await runSweeps(worker!);
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: false, retired: true, retired_expiry: true, on_board: false },
      'the sweep did not retire it');
    await editAndApproveProperty(id, k);
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: true, retired: false, retired_expiry: false, on_board: true });
    assert.deepEqual(await told(id), LIVE_PROPERTY);
  });

  test('a licence that lapsed again before the approval leaves it off, and the notice names the licence', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await lapsedProperty(k);
    await runSweeps(worker!);
    await takeDownAndEditProperty(id, k);
    // Time passes while it waits for review: the licence the edit carried lapses. (A content change, so it stays pending.)
    await owner!.query(`UPDATE properties SET ad_license_expiry = '2019-06-01' WHERE id = $1`, [id]);
    assert.equal(await asModerator((tx) => decideProperty(tx, id, 'approved', null, 60)), 'decided');
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: false, retired: true, retired_expiry: true, on_board: false });
    assert.deepEqual(await told(id), {
      title: 'تم اعتماد إعلانك العقاري',
      // 0549: published, it is not edited; its owner deletes it and adds a new one.
      body: 'إعلانك "فيلا للبيع محدثة" اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا بترخيص سارٍ',
    });
  });

  test('the owner\'s own switch ends the retirement, so a pause made after it is not undone by the next approval', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await lapsedProperty(k);
    await runSweeps(worker!);
    // Taken down, the licence renewed, then switched on by its owner before any approval: the switch-on clears the retirement.
    await takeDownAndEditProperty(id, k);
    await asSeller((tx) => setPropertyFlags(tx, id, { isActive: true }));
    assert.deepEqual(await propertyRow(id), { status: 'pending', is_active: true, retired: false, retired_expiry: false, on_board: false });
    // Then paused, and edited again while it waits (not yet published, so it is edited): the approval keeps the owner's pause.
    await asSeller((tx) => setPropertyFlags(tx, id, { isActive: false }));
    assert.deepEqual(await asSeller(async (tx) => editProperty(tx, id, (await propertyDraft(k)) as never)), { outcome: 'saved', status: 'pending' });
    assert.equal(await asModerator((tx) => decideProperty(tx, id, 'approved', null, 60)), 'decided');
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: false, retired: false, retired_expiry: false, on_board: false });
    assert.deepEqual(await told(id), {
      title: 'تم اعتماد إعلانك العقاري',
      body: 'إعلانك "فيلا للبيع محدثة" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات',
    });
  });
});

// PAUSED-RENEW (0361; rev11's WP5 on SWITCH-RUN). A property's run ends in `properties_live`'s filter and no sweep
// switches it off, so the pause that outlives a run is the OWNER's: before 0361 the approval kept it, where the same
// steps on a goods listing (above) put it back on the board.
/** An approved property with a current licence, its run still going (a month ahead). */
async function approvedProperty(t: string): Promise<string> {
  await owner!.query('BEGIN');
  const id = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id,
      price, area, ad_license_number, ad_license_expiry)
    VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', $3, $4, 2500000, 400, '7200012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + 365)
    RETURNING id`, [A.id, t, CITY, REGION])).rows[0].id as string;
  await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, 1, $2), ($1, 2, $3), ($1, 3, $4)`,
    [id, `https://x/${t}1.webp`, `https://x/${t}2.webp`, `https://x/${t}3.webp`]);
  await owner!.query('COMMIT');
  await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}

describe('a property paused in a run that has since ended comes back with the next approval (PAUSED-RENEW)', () => {
  test('paused by its owner, the run over, a takedown, an edit, an approval → on the board, and told so', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await approvedProperty(k);
    await asSeller((tx) => setPropertyFlags(tx, id, { isActive: false }));
    await owner!.query(`UPDATE properties SET expires_at = now() - interval '1 minute' WHERE id = $1`, [id]);
    await runSweeps(worker!);
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: false, retired: false, retired_expiry: false, on_board: false },
      'CONTROL: paused, run over, nothing retired it');
    await editAndApproveProperty(id, k);
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: true, retired: false, retired_expiry: false, on_board: true });
    assert.deepEqual(await told(id), LIVE_PROPERTY);
  });

  // 0362 (rev11's FEATURE REVIEW 25, F-1, their P3b): the licence had lapsed too, so the approval that replaces the
  // ended run cannot switch it on; it marks the property retired for its licence, and the approval after the licence is
  // fixed switches it on by 0350's path, where the old pause carried into the new run.
  test('paused, run over, licence lapsed: the approval leaves it off and marks it retired; the licence fixed, the next approval puts it on the board', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await approvedProperty(k);
    await asSeller((tx) => setPropertyFlags(tx, id, { isActive: false }));
    // The run ends and the licence lapses (a content change: back to pending, as an edit would send it).
    await owner!.query(`UPDATE properties SET expires_at = now() - interval '1 minute', ad_license_expiry = '2019-06-01' WHERE id = $1`, [id]);
    assert.equal(await asModerator((tx) => decideProperty(tx, id, 'approved', null, 60)), 'decided');
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: false, retired: true, retired_expiry: true, on_board: false },
      'the blocked switch-on was not owed');
    assert.deepEqual(await told(id), {
      title: 'تم اعتماد إعلانك العقاري',
      body: 'إعلانك "فيلا للبيع" اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا بترخيص سارٍ',
    });
    await editAndApproveProperty(id, k);
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: true, retired: false, retired_expiry: false, on_board: true });
    assert.deepEqual(await told(id), LIVE_PROPERTY);
  });

  test('CONTROL: a pause in a run still going stays a pause, and the notice says so', async (t) => {
    if (needDb(t)) return;
    const k = tag(), id = await approvedProperty(k);
    await asSeller((tx) => setPropertyFlags(tx, id, { isActive: false }));
    await editAndApproveProperty(id, k);
    assert.deepEqual(await propertyRow(id), { status: 'approved', is_active: false, retired: false, retired_expiry: false, on_board: false });
    assert.deepEqual(await told(id), {
      title: 'تم اعتماد إعلانك العقاري',
      body: 'إعلانك "فيلا للبيع محدثة" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات',
    });
  });
});
