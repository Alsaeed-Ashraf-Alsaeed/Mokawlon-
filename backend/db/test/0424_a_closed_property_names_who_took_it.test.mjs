// منصة مقاولون — 0424: a confirmed deal stops being "the one that closed the ad" when its ad is reopened, so «عقاراتي» names the taker
// of the deal that closed the ad and nobody else. Rows are written the way 0401's test writes them (ETL mode for the ad, doors as the
// app role with a session).
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = 'q417-closer-';
const KEYS = ['owner', 'taker', 'other'];
let db, app, ids = {}, city, threads = {};

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  const like = [`${TAG}%`];
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`, like);
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, like);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, like);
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
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
  for (const k of KEYS) {
    ids[k] = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, k])).rows[0].id;
  }
  await db.query('COMMIT');
  for (const k of ['taker', 'other']) {
    threads[k] = (await asApp(ids[k], 'SELECT conversation_open($1, $2, NULL) AS id', [ids.owner, 'x'])).rows[0].id;
  }
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
});

let n = 0;
/** One property of the owner, approved and live, written the way the loader writes it. */
async function advert() {
  const slug = `q417-${process.pid}-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'فيلا للبيع في حي النرجس', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [ids.owner, slug, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
const contact = (who, ad) => asApp(who, "SELECT advert_contact_note('property', $1) AS v", [ad]);
const propose = async (ad, thread) => (await asApp(ids.owner, 'SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [ad, thread])).rows[0];
const answer = async (who, deal, accept) => (await asApp(who, 'SELECT outcome FROM property_deal_answer($1, $2)', [deal, accept])).rows[0].outcome;
/** The ad's deal (confirmed) with `who`: contact, propose, accept. */
async function sold(ad, who) {
  await contact(ids[who], ad);
  const p = await propose(ad, threads[who]);
  assert.equal(p.outcome, 'proposed');
  assert.equal(await answer(ids[who], p.deal_id, true), 'confirmed');
  return p.deal_id;
}
/** The owner's own switch (G9), as the app role: the path «تحديث حالة الصفقة» takes. */
const setDeal = (ad, status) => asApp(ids.owner,
  'UPDATE properties SET deal_status = $2::property_deal_status WHERE id = $1 AND owner_id = app_account_id() RETURNING id', [ad, status]);
const reopened = async (deal) => (await db.query('SELECT reopened_at IS NOT NULL AS r FROM property_deals WHERE id = $1', [deal])).rows[0].r;
/** What «عقاراتي» reads: the confirmed deal of the ad that was never reopened, as the owner. */
const closer = async (ad) => (await asApp(ids.owner,
  `SELECT d.id FROM property_deals d WHERE d.property_id = $1 AND d.state = 'confirmed' AND d.reopened_at IS NULL`, [ad])).rows.map((r) => r.id);

describe('0424 the deal that closed the ad', () => {
  test('the column, its CHECK, and the trigger are there; the app role can neither write the column nor run the function', async () => {
    const col = await db.query(`SELECT data_type FROM information_schema.columns WHERE table_name = 'property_deals' AND column_name = 'reopened_at'`);
    assert.equal(col.rows[0]?.data_type, 'timestamp with time zone');
    const trg = await db.query(`SELECT 1 FROM pg_trigger WHERE tgname = 'properties_reopen_deals' AND tgrelid = 'properties'::regclass`);
    assert.equal(trg.rowCount, 1);
    const ad = await advert();
    const id = await sold(ad, 'taker');
    const write = await refusalOf(() => asApp(ids.owner, 'UPDATE property_deals SET reopened_at = NULL WHERE id = $1', [id]));
    assert.equal(write.code, '42501', 'the owner of the ad cannot un-reopen a deal by hand');
    const run = await refusalOf(() => asApp(ids.owner, 'SELECT trg_properties_reopen_deals()'));
    assert.equal(run.code, '42501');
    // Only a confirmed deal is ever reopened.
    await contact(ids.other, await advert());
    const open = (await propose((await db.query(`SELECT advert_id FROM advert_contacts WHERE other_id = $1 ORDER BY first_at DESC LIMIT 1`, [ids.other])).rows[0].advert_id, threads.other)).deal_id;
    const bad = await refusalOf(() => inEtl('UPDATE property_deals SET reopened_at = now() WHERE id = $1', [open]));
    assert.equal(bad.constraint, 'property_deals_reopened_confirmed');
  });

  test('sold: the deal closes the ad and is its closer; the owner reads it', async () => {
    const ad = await advert();
    const id = await sold(ad, 'taker');
    assert.equal(await reopened(id), false);
    assert.deepEqual(await closer(ad), [id]);
  });

  test('reopened by the owner and closed again BY HAND: nobody is named (the case a read of the latest confirmed deal got wrong)', async () => {
    const ad = await advert();
    const id = await sold(ad, 'taker');
    assert.equal((await setDeal(ad, 'available')).rowCount, 1);
    assert.equal(await reopened(id), true);
    assert.equal((await setDeal(ad, 'closed')).rowCount, 1);
    assert.equal(await reopened(id), true, 'closing by hand does not bring the old taker back');
    assert.deepEqual(await closer(ad), []);
  });

  test('reopened and sold to another person: the second deal is the closer, the first stays confirmed and reopened', async () => {
    const ad = await advert();
    const first = await sold(ad, 'taker');
    await setDeal(ad, 'reserved');
    assert.equal(await reopened(first), true, "'reserved' is a reopening as well: the ad is back on the board");
    const second = await sold(ad, 'other');
    assert.deepEqual(await closer(ad), [second]);
    const states = (await db.query('SELECT state::text AS s FROM property_deals WHERE property_id = $1 ORDER BY id', [ad])).rows.map((r) => r.s);
    assert.deepEqual(states, ['confirmed', 'confirmed']);
  });

  test('changes that keep the ad closed touch no deal: an edit sends it to review, a pause, a closed-to-closed write', async () => {
    const ad = await advert();
    const id = await sold(ad, 'taker');
    await asApp(ids.owner, `UPDATE properties SET title = 'فيلا للبيع في حي النرجس - محدث' WHERE id = $1`, [ad]);
    assert.equal((await db.query('SELECT status::text AS s, deal_status::text AS d FROM properties WHERE id = $1', [ad])).rows[0].d, 'closed');
    await asApp(ids.owner, 'UPDATE properties SET is_active = false WHERE id = $1', [ad]);
    await setDeal(ad, 'closed');
    assert.equal(await reopened(id), false);
    assert.deepEqual(await closer(ad), [id]);
  });

  test('the rating does not read the column: a reopened deal is still rated by its taker, once', async () => {
    const ad = await advert();
    const id = await sold(ad, 'taker');
    await setDeal(ad, 'available');
    assert.equal(await reopened(id), true);
    const can = (await asApp(ids.taker, 'SELECT property_review_can_write($1) AS v', [id])).rows[0].v;
    assert.equal(can, true);
  });

  test('the other party reads the column too, through the same row policy, and a stranger reads no deal', async () => {
    const ad = await advert();
    const id = await sold(ad, 'taker');
    const asTaker = await asApp(ids.taker, 'SELECT reopened_at FROM property_deals WHERE id = $1', [id]);
    assert.equal(asTaker.rowCount, 1);
    const asOther = await asApp(ids.other, 'SELECT reopened_at FROM property_deals WHERE id = $1', [id]);
    assert.equal(asOther.rowCount, 0);
  });
});
