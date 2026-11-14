// منصة مقاولون — 0434 (NOTIFY-ALL item 12, G1): a deal proposal voided because its ad left the live set tells the person named,
// once, by the system, opening the chat the deal is in (0450; the chat list before it) — on both boards. Every claim is read in an INBOX, never in the deal row alone (an
// event or a state is a promise, not a delivery). Ads are written the way the loader writes them (ETL mode), the deal is made
// through its doors as the app role, and each cause of a void is a plain row change as the owner role, NOT in ETL mode: in ETL
// mode the void tells nobody, and that arm is a test of its own.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const TAG = `q434-${process.pid}-`;
const KEYS = ['owner', 'taker', 'gone', 'held', 'leaver'];
const ids = {};
let db, app, worker, city, n = 0;

const TITLE = 'أُلغي طلب التأكيد';
// 0450: a tap opens the deal's chat, the pair's one thread here (deal_conversation; 0450's test holds its rule and its fallback).
const told = (adTitle, chat) => ({
  type: 'system', title: TITLE, body: `لم يعد مطلوبًا منك تأكيد أخذ «${adTitle}»، لأن الإعلان لم يعد معروضًا.`,
  opens: null, target_type: 'chat', target_id: chat, actor_id: null, by_system: true,
});

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** A write as the owner role, NOT in ETL mode, with `who` as the session's account (null: no account, as the worker's sweeps).
 *  Only `app.account_id` is set: app_account_id() believes it from this login whatever `app.role` says, and 0396's own causes
 *  are written with no role set. */
const asCaller = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE $1)`, [`${TAG}%`]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`);
  await inEtl(`DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE $1`, [`${TAG}%`]);
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  for (const k of KEYS) {
    ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, k])).rows[0].id;
  }
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
});

/** A live property of `owner` (0396's way: three photos, approved, licence current). */
async function property(owner, title) {
  const slug = `q434-${process.pid}-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, slug, title, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** A live goods listing of `owner` (0413's way: one photo, approved). */
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, `q434-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q434-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
const BOARDS = {
  property: { make: property, table: 'properties', deals: 'property_deals', fk: 'property_id' },
  listing: { make: listing, table: 'listings', deals: 'listing_deals', fk: 'listing_id' },
};
/** An open proposal on a fresh live ad of `board`: the person named contacted it, the publisher proposed. `{ ad, deal, th }`, th the pair's thread. */
async function proposed(board, { owner = ids.owner, taker = ids.taker, title = 'إعلان للتجربة' } = {}) {
  const b = BOARDS[board];
  const ad = await b.make(owner, title);
  assert.equal((await asApp(taker, 'SELECT advert_contact_note($1, $2) AS v', [board, ad])).rows[0].v, true);
  const th = await thread(owner, taker);
  // The pair's meter (three a day, shared by both boards) is not what any test here is about.
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  const r = (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, th])).rows[0];
  assert.equal(r.outcome, 'proposed', `${board}: the proposal was made`);
  // The proposal's own notice («هل أخذت …؟», 0396/0413) is not what any test here reads: each inbox starts empty after it.
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[owner, taker]]);
  return { ad, deal: r.deal_id, th };
}
const stateOf = async (board, deal) => (await db.query(`SELECT state::text AS s FROM ${BOARDS[board].deals} WHERE id = $1`, [deal])).rows[0].s;
const notices = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;

describe('0434 a void tells the person named, once, by the system — on both boards', () => {
  const CAUSES = {
    property: [
      ['closed by the owner (G9)', "deal_status = 'closed'"], ['paused', 'is_active = false'], ['rejected', "status = 'rejected'"],
      ['sent back for review', "status = 'pending'"], ['deleted', 'deleted_at = now()'], ['its owner suspended or deleted', 'owner_visible = false'],
    ],
    listing: [
      ['sold elsewhere', "deal_status = 'sold'"], ['paused', 'is_active = false'], ['rejected', "status = 'rejected'"],
      ['sent back for review', "status = 'pending'"], ['deleted', 'deleted_at = now()'], ['its publisher suspended or deleted', 'owner_visible = false'],
    ],
  };
  for (const board of ['property', 'listing']) {
    for (const [why, set] of CAUSES[board]) {
      test(`${board}, ${why}: the person named is told once; the publisher hears nothing; an update of the ad already out tells nothing more`, async () => {
        const { ad, deal, th } = await proposed(board);
        await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.owner, ids.taker]]);
        await asCaller(ids.owner, `UPDATE ${BOARDS[board].table} SET ${set} WHERE id = $1`, [ad]);
        assert.equal(await stateOf(board, deal), 'voided');
        assert.deepEqual(await notices(ids.taker), [told('إعلان للتجربة', th)]);
        assert.deepEqual(await notices(ids.owner), [], 'the publisher was told of a void');
        await asCaller(ids.owner, `UPDATE ${BOARDS[board].table} SET price = price + 1 WHERE id = $1`, [ad]);
        assert.equal((await notices(ids.taker)).length, 1, 'a second update of an ad already out told again');
      });
    }
  }
  test('the ad\'s title is cut at its last whole word within 40, with «…», as the withdrawal\'s', async () => {
    const long = 'شقة واسعة للبيع في حي الملقا قريبة من الخدمات والمدارس والطريق';
    assert.ok([...long].length > 40, 'CONTROL: the title is longer than the trim');
    const { ad, th } = await proposed('property', { title: long });
    await asCaller(ids.owner, 'UPDATE properties SET is_active = false WHERE id = $1', [ad]);
    // The 40th code point is inside «الخدمات»: the words before it, then «…» (0454's notice_cut; until then «… قريبة من ال»).
    assert.deepEqual(await notices(ids.taker), [told('شقة واسعة للبيع في حي الملقا قريبة من…', th)]);
  });
});

describe('0434 what is not a void writes no void notice', () => {
  for (const board of ['property', 'listing']) {
    test(`${board}: «نعم» closes the ad and the person named, who said it, hears no void (the answer writes 'confirmed' before it closes)`, async () => {
      const { ad, deal } = await proposed(board);
      await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.owner, ids.taker]]);
      const r = (await asApp(ids.taker, `SELECT outcome, deal_state FROM ${board}_deal_answer($1, true)`, [deal])).rows[0];
      assert.equal(r.deal_state, 'confirmed');
      const closed = (await db.query(`SELECT deal_status::text AS d FROM ${BOARDS[board].table} WHERE id = $1`, [ad])).rows[0].d;
      assert.equal(closed, board === 'property' ? 'closed' : 'sold', 'CONTROL: the ad left the live set, so the void trigger ran');
      assert.deepEqual((await notices(ids.taker)).filter((x) => x.title === TITLE), []);
      assert.equal((await notices(ids.owner)).length, 1, 'CONTROL: the publisher is told of the confirmation, as before');
    });
    test(`${board}: a withdrawal tells the person named with ITS words; the ad leaving afterwards tells nothing more`, async () => {
      const { ad, deal } = await proposed(board);
      await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.owner, ids.taker]]);
      assert.equal((await asApp(ids.owner, `SELECT outcome FROM ${board}_deal_withdraw($1)`, [deal])).rows[0].outcome, 'withdrawn');
      await asCaller(ids.owner, `UPDATE ${BOARDS[board].table} SET is_active = false WHERE id = $1`, [ad]);
      assert.deepEqual((await notices(ids.taker)).map((x) => x.title), ['سحب صاحب الإعلان طلب التأكيد']);
    });
  }
});

describe('0434 who is not told', () => {
  test('in ETL mode the proposal is voided and nobody is told', async () => {
    for (const board of ['property', 'listing']) {
      const { ad, deal } = await proposed(board);
      await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.owner, ids.taker]]);
      await inEtl(`UPDATE ${BOARDS[board].table} SET is_active = false WHERE id = $1`, [ad]);
      assert.equal(await stateOf(board, deal), 'voided', `${board}: CONTROL, the void ran`);
      assert.deepEqual([...await notices(ids.taker), ...await notices(ids.owner)], [], `${board}: somebody was told in ETL mode`);
    }
  });
  test('a person named whose account is deleted is not told; a suspended one is (the suspension ends)', async () => {
    const gone = await proposed('property', { taker: ids.gone });
    const held = await proposed('listing', { taker: ids.held });
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
    await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [ids.held]);
    try {
      await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.gone, ids.held]]);
      await asCaller(ids.owner, 'UPDATE properties SET is_active = false WHERE id = $1', [gone.ad]);
      await asCaller(ids.owner, 'UPDATE listings SET is_active = false WHERE id = $1', [held.ad]);
      assert.equal(await stateOf('property', gone.deal), 'voided', 'CONTROL: the deleted person\'s proposal was voided');
      assert.deepEqual(await notices(ids.gone), [], 'a deleted account was told');
      assert.deepEqual(await notices(ids.held), [told('إعلان للتجربة', held.th)]);
    } finally {
      await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.gone]);
      await inEtl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [ids.held]);
    }
  });
  test('the caller who IS the person named is not told what they did; the same write by anyone else tells them', async () => {
    for (const board of ['property', 'listing']) {
      const self = await proposed(board);
      await asCaller(ids.taker, `UPDATE ${BOARDS[board].table} SET is_active = false WHERE id = $1`, [self.ad]);
      assert.equal(await stateOf(board, self.deal), 'voided', `${board}: CONTROL, the void ran`);
      assert.deepEqual(await notices(ids.taker), [], `${board}: the person named was told what they did themselves`);
      const other = await proposed(board);
      await asCaller(null, `UPDATE ${BOARDS[board].table} SET is_active = false WHERE id = $1`, [other.ad]);
      assert.deepEqual(await notices(ids.taker), [told('إعلان للتجربة', other.th)], `${board}: a write with no account (the worker's) told nobody`);
      await inEtl('DELETE FROM notifications WHERE account_id = $1', [ids.taker]);
    }
  });
});

describe('0434 the paths that take ads off in bulk', () => {
  test('the worker\'s retire sweep takes an expired listing off the board and tells the person named then', async () => {
    const { ad, deal, th } = await proposed('listing');
    await inEtl("UPDATE listings SET expires_at = now() - interval '1 minute' WHERE id = $1", [ad]);
    assert.equal(await stateOf('listing', deal), 'proposed', 'CONTROL: time changed no row the void reads');
    let retired = 0;
    for (let i = 0; i < 50; i++) { const k = (await worker.query('SELECT count(*)::int AS k FROM retire_expired_listings(200)')).rows[0].k; retired += k; if (k === 0) break; }
    assert.ok(retired >= 1, 'CONTROL: the sweep retired the listing');
    assert.equal(await stateOf('listing', deal), 'voided');
    assert.deepEqual(await notices(ids.taker), [told('إعلان للتجربة', th)]);
  });
  test('a publisher who deletes their account takes their ads off both boards, and the person named is told once for each', async () => {
    const p = await proposed('property', { owner: ids.leaver, title: 'عقار من يغادر' });
    const l = await proposed('listing', { owner: ids.leaver, title: 'سلعة من يغادر' });
    await inEtl('DELETE FROM notifications WHERE account_id = $1', [ids.taker]);
    await asCaller(ids.leaver, 'SELECT account_delete($1)', [ids.leaver]);
    assert.deepEqual([await stateOf('property', p.deal), await stateOf('listing', l.deal)], ['voided', 'voided']);
    const got = await notices(ids.taker);
    assert.deepEqual(got.map((x) => x.body).sort(), [told('عقار من يغادر', p.th).body, told('سلعة من يغادر', l.th).body].sort());
    // 0450: each opens the chat of its own deal, the pair's one thread here.
    assert.deepEqual(got.map((x) => [x.target_type, x.target_id, x.opens]), [['chat', p.th, null], ['chat', l.th, null]]);
    assert.ok(got.every((x) => x.by_system && x.actor_id === null), 'a notice named the account that left');
  });
});

describe('0434 the two functions as installed', () => {
  test('SECURITY DEFINER with a fixed search_path, and no role but the owner executes either; the trigger WHENs are still 0396\'s and 0413\'s', async () => {
    for (const fn of ['trg_properties_void_deals', 'trg_listings_void_deals']) {
      const { rows: [f] } = await db.query(
        `SELECT p.prosecdef, p.proconfig, has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS a,
                has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS w, has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS r
           FROM pg_proc p WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace`, [fn]);
      assert.deepEqual([f.prosecdef, f.proconfig, f.a, f.w, f.r], [true, ['search_path=public'], false, false, false], fn);
    }
    for (const [tg, rel] of [['properties_void_deals', 'properties'], ['listings_void_deals', 'listings']]) {
      const def = (await db.query('SELECT pg_get_triggerdef(oid) AS d FROM pg_trigger WHERE tgname = $1', [tg])).rows[0].d;
      assert.match(def, new RegExp(`AFTER UPDATE ON public\\.${rel} FOR EACH ROW WHEN`, 'i'), tg);
    }
  });
});
