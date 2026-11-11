// منصة مقاولون — 0401 (a fix to S-A): an ad reopened after a confirmed deal can be proposed and confirmed AGAIN. 0396 had a unique index
// on the confirmed deal of an ad, so the second confirmation threw 23505 out of property_deal_answer (HTTP 500). Rows are written the way
// 0396's test writes them (ETL mode for the ad, doors as the app role with a session).
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const TAG = 'q400-reopen-';
const KEYS = ['owner', 'taker', 'stranger', 'other', 'gone'];
let db, app, ro, ids = {}, city, threads = {};

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  const like = [`${TAG}%`];
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, like);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, like);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`, like);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`, like);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, like);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', like);
}
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
  for (const k of KEYS) {
    ids[k] = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, k])).rows[0].id;
  }
  await db.query('COMMIT');
  // The threads are opened the way a person opens them: the other side calls conversation_open.
  for (const k of ['taker', 'stranger', 'other', 'gone']) {
    threads[k] = (await asApp(ids[k], 'SELECT conversation_open($1, $2, NULL) AS id', [ids.owner, 'x'])).rows[0].id;
  }
  // A thread the owner is NOT in: the taker and the stranger.
  threads.foreign = (await asApp(ids.stranger, 'SELECT conversation_open($1, $2, NULL) AS id', [ids.taker, 'x'])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await ro?.end(); } });
// Each test starts with no meter taken and no notice in anybody's inbox: what a test reads is its own.
beforeEach(async () => {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
});

let n = 0;
/** One property of `owner`, approved and live (its licence current), written the way the loader writes it: the floor of three photos is met at commit. */
async function advert({ owner = ids.owner, title = 'شقة للبيع في حي الملقا', group = 'sale', deal = 'available' } = {}) {
  const slug = `q400-${process.pid}-${++n}`;
  const offer = group === 'wanted' ? 'wantedBuy' : 'sale';
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', $4, $5, $6, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, slug, title, offer, group, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days', deal_status = $2::property_deal_status WHERE id = $1`, [id, deal]);
  return id;
}
const contact = (who, ad) => asApp(who, "SELECT advert_contact_note('property', $1) AS v", [ad]);
const propose = async (who, ad, thread) => (await asApp(who, 'SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [ad, thread])).rows[0];
const answer = async (who, deal, accept) => (await asApp(who, 'SELECT outcome, deal_state FROM property_deal_answer($1, $2)', [deal, accept])).rows[0];
const withdraw = async (who, deal) => (await asApp(who, 'SELECT outcome, deal_state FROM property_deal_withdraw($1)', [deal])).rows[0];
const deal = async (id) => (await db.query('SELECT state::text, answered_at IS NOT NULL AS answered, property_title FROM property_deals WHERE id = $1', [id])).rows[0];
const dealsOf = async (ad) => (await db.query('SELECT state::text FROM property_deals WHERE property_id = $1 ORDER BY id', [ad])).rows.map((r) => r.state);
const advertRow = async (ad) => (await db.query('SELECT deal_status::text AS deal, status::text AS status FROM properties WHERE id = $1', [ad])).rows[0];
const notices = async (account) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system FROM notifications WHERE account_id = $1 ORDER BY id`, [account])).rows;
const meterRows = async () => Number((await db.query(`SELECT count(*) AS n FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`)).rows[0].n);
/** A live ad that the taker has contacted: `{ ad, id }`, the proposal not yet made. */
const contacted = async (opts = {}) => { const ad = await advert(opts); await contact(ids.taker, ad); return ad; };
/** A proposal made and open: `{ ad, id }`. */
const proposed = async (opts = {}) => {
  const ad = await contacted(opts);
  const r = await propose(ids.owner, ad, threads.taker);
  assert.equal(r.outcome, 'proposed');
  return { ad, id: r.deal_id };
};


describe('0401 a reopened ad can be confirmed again', () => {
  test('the index that forbade it is gone, and the one-open-proposal rule that is its neighbour stands', async () => {
    const gone = await db.query("SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'property_deals_one_confirmed'");
    assert.equal(gone.rowCount, 0, 'a second confirmed deal of one ad must be storable');
    const { ad, id } = await proposed();
    const dup = await refusalOf(() => db.query("INSERT INTO property_deals (property_id, owner_id, taker_id, property_title) VALUES ($1,$2,$3,'x')", [ad, ids.owner, ids.other]));
    assert.equal(dup.constraint, 'property_deals_one_open', 'one open proposal per ad still holds');
    assert.ok(id);
  });

  test('confirmed, reopened by the owner (G9), proposed to another person, confirmed: both deals are confirmed and the ad is closed again', async () => {
    const { ad, id } = await proposed();
    assert.equal((await answer(ids.taker, id, true)).outcome, 'confirmed');
    assert.deepEqual(await advertRow(ad), { deal: 'closed', status: 'approved' });
    await inEtl("UPDATE properties SET deal_status = 'available' WHERE id = $1", [ad]);
    await contact(ids.other, ad);
    const again = await propose(ids.owner, ad, threads.other);
    assert.equal(again.outcome, 'proposed');
    const r = await answer(ids.other, again.deal_id, true);
    assert.deepEqual(r, { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual(await dealsOf(ad), ['confirmed', 'confirmed']);
    assert.equal((await advertRow(ad)).deal, 'closed');
  });

  test('without the reopening a closed ad is neither proposed nor confirmed again: the live check is what stops it, not an index', async () => {
    // the second person contacted the ad while it was still live (a closed ad records no contact), and the first was confirmed
    const ad = await contacted();
    await contact(ids.other, ad);
    const id = (await propose(ids.owner, ad, threads.taker)).deal_id;
    assert.equal((await answer(ids.taker, id, true)).outcome, 'confirmed');
    assert.equal((await propose(ids.owner, ad, threads.other)).outcome, 'not_live');
    // a proposal that was open when the ad was closed by hand is voided by the trigger, so it cannot be confirmed either
    const ad2 = await contacted();
    const open = (await propose(ids.owner, ad2, threads.taker)).deal_id;
    await inEtl("UPDATE properties SET deal_status = 'closed' WHERE id = $1", [ad2]);
    assert.equal((await answer(ids.taker, open, true)).outcome, 'not_open');
    assert.equal((await deal(open)).state, 'voided');
    assert.equal((await advertRow(ad2)).deal, 'closed');
  });
});
