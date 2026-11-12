// منصة مقاولون — 0435 (NOTIFY-ALL item 12, G2): an account that leaves takes the deal proposals waiting for its «نعم» with it.
//
//   V1  through the app's own door (`account_delete_confirm`): every OPEN proposal that names the leaver is voided, on both boards; the
//       publisher of each is told ONCE PER AD, in the words below, with the ad as the target, no name and no actor; a proposal that was
//       not open does not move, nor one that names somebody else; the ad takes a new proposal at once. The leaver's OWN ads are 0434's:
//       their persons named are told in 0434's words, and nobody hears 0435's.
//   V2  a retry tells nobody twice; in ETL mode the proposals are voided and nobody is told; a publisher whose account is deleted is not
//       told (a row written by hand: leaving takes a publisher's ads off the boards, and 0434 voids their proposals then).
//   V3  a door in the same moment, each overlap PROVEN (the second party is seen queued on a row lock): the deletion first, the
//       publisher's withdrawal waits at the deal and finds it voided, and the publisher is told once; the withdrawal first, the deletion
//       waits at the deal, leaves it withdrawn and tells nobody; a change of the ad first, the deletion leaves the void it made.
//       And the window the header names: a proposal made while the deletion is open stays proposed, and its publisher can withdraw it.
//   V4  what was already there: the migration's own statements void the open proposals that name an account deleted before them, at
//       the moment it left (or at the proposal, if that came later), and tell nobody; a live person named is not touched.
//   M   account_delete is 0428's body with ONE counted insertion (0301's method, file against file); the installed text is the last
//       migration's; the file says nothing else; the grant is the owner's alone, as installed.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_an_account_that_leaves_voids_the_proposals_naming_it.sql'));
const NUM = FILE?.slice(0, 4);

// No phone at all: the accounts are found by a tag in `legacy_phone`, so no number is written down or built here.
const TAG = `q435-${process.pid}-`;
const SECRET_NAME = 'اسم-فريد-435';
let db, app, city, n = 0;
const ids = {};

// The words, written down independently of the migration: they are the contract the apps render. A tap opens the ad.
const GONE = (adTitle, board, ad) => ({
  type: 'system', title: 'أُلغي طلب التأكيد',
  body: `لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «${adTitle}». يمكنك اختيار شخص آخر.`,
  opens: null, target_type: board, target_id: ad, actor_id: null, by_system: true,
});
// 0434's, to the person named on the leaver's OWN ad: here only to show the two halves do not double up.
const VOIDED = (adTitle) => ({
  type: 'system', title: 'أُلغي طلب التأكيد', body: `لم يعد مطلوبًا منك تأكيد أخذ «${adTitle}»، لأن الإعلان لم يعد معروضًا.`,
  opens: 'myChats', target_type: null, target_id: null, actor_id: null, by_system: true,
});

const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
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
  await inEtl(`DELETE FROM account_delete_codes WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE $1`, [`${TAG}%`]);
}

/** A fresh account. Every test that deletes somebody makes its own leaver. */
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  ids.owner = await mk('ناشر أول'); ids.owner2 = await mk('ناشر ثانٍ'); ids.other = await mk('شخص آخر');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => { await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`); });

/** A live property of `owner` (0396's way: three photos, approved, licence current). */
async function property(owner, title) {
  const slug = `q435-${process.pid}-${++n}`;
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
      [owner, `q435-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q435-' || $2 || '.webp')`, [id, tag]);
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
  property: { make: property, table: 'properties', deals: 'property_deals' },
  listing: { make: listing, table: 'listings', deals: 'listing_deals' },
};
/** `taker` contacts `ad` and `owner` proposes it to them through the door. The proposal's own notice is cleared. */
async function propose(board, ad, owner, taker) {
  assert.equal((await asApp(taker, 'SELECT advert_contact_note($1, $2) AS v', [board, ad])).rows[0].v, true);
  const th = await thread(owner, taker);
  // The pair's meter (three a day, shared by both boards) is not what any test here is about.
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  const r = (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, th])).rows[0];
  assert.equal(r.outcome, 'proposed', `${board}: the proposal was made`);
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[owner, taker]]);
  return r.deal_id;
}
/** An open proposal on a fresh live ad of `board`. `{ ad, deal }`. */
async function proposed(board, { owner = ids.owner, taker, title = 'إعلان للتجربة' }) {
  const ad = await BOARDS[board].make(owner, title);
  return { ad, deal: await propose(board, ad, owner, taker) };
}
const answer = (board, who, deal, yes) => asApp(who, `SELECT * FROM ${board}_deal_answer($1, $2)`, [deal, yes]).then((r) => r.rows[0]);
const withdraw = (board, who, deal) => asApp(who, `SELECT * FROM ${board}_deal_withdraw($1)`, [deal]).then((r) => r.rows[0]);
const dealOf = async (board, deal) => (await db.query(`SELECT state::text AS state, answered_at FROM ${BOARDS[board].deals} WHERE id = $1`, [deal])).rows[0];
const NOTICE = 'type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system';
const notices = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY target_id NULLS FIRST, id`, [who])).rows;
const clearInboxes = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);

const CODE = "sha256('435'::bytea)";
/** The app's own door: a code in hand, the confirm. */
const deleteByConfirm = async (id) => {
  await db.query('DELETE FROM account_delete_codes WHERE account_id = $1', [id]);
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [id]);
  return (await asApp(id, `SELECT * FROM account_delete_confirm(${CODE})`)).rows[0];
};
/** The definer itself, as the person (what the confirm door runs): the retry. */
const deleteDirect = async (id) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
    await db.query('SELECT account_delete($1)', [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const byAd = (a, b) => (a.target_id < b.target_id ? -1 : a.target_id > b.target_id ? 1 : 0);

describe('V1 the app\'s door: the open proposals naming the leaver are voided, and each publisher is told once per ad', () => {
  test('voided on both boards; told by value, the ad as the target; nothing else moves; the ad takes a new proposal at once', async () => {
    const L = await mk(SECRET_NAME);
    const ap1 = await proposed('property', { taker: L, title: 'شقة للبيع في حي الملقا' });
    const al1 = await proposed('listing', { taker: L, title: 'أسمنت مقاوم للأملاح' });
    // A title longer than the forty characters every deal notice keeps of it.
    const LONG = 'فيلا للبيع في حي النرجس شمال الرياض بمساحة كبيرة وحديقة';
    assert.ok(LONG.length > 40);
    const ap2 = await proposed('property', { owner: ids.owner2, taker: L, title: LONG });
    // Not open, so not touched: declined by the leaver, withdrawn by the publisher, confirmed (the ad closed).
    const ap3 = await proposed('property', { taker: L, title: 'أرض مرفوضة' });
    assert.equal((await answer('property', L, ap3.deal, false)).outcome, 'declined');
    const al2 = await proposed('listing', { taker: L, title: 'سلعة مسحوبة' });
    assert.equal((await withdraw('listing', ids.owner, al2.deal)).outcome, 'withdrawn');
    const ap5 = await proposed('property', { taker: L, title: 'شقة مؤكدة' });
    assert.equal((await answer('property', L, ap5.deal, true)).outcome, 'confirmed');
    // Open, but naming somebody else.
    const ap4 = await proposed('property', { taker: ids.other, title: 'شقة لشخص آخر' });
    // The leaver's OWN ad with a proposal to somebody: 0434's half.
    const own = await proposed('property', { owner: L, taker: ids.other, title: 'عقار من يغادر' });
    const settled = { ap3: await dealOf('property', ap3.deal), al2: await dealOf('listing', al2.deal), ap5: await dealOf('property', ap5.deal) };
    await clearInboxes([ids.owner, ids.owner2, ids.other, L]);

    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');

    for (const [board, d] of [['property', ap1], ['listing', al1], ['property', ap2]]) {
      const row = await dealOf(board, d.deal);
      assert.equal(row.state, 'voided', `${board}: an open proposal naming the leaver was not voided`);
      assert.ok(row.answered_at instanceof Date, 'a void with no moment');
    }
    assert.deepEqual({ ap3: await dealOf('property', ap3.deal), al2: await dealOf('listing', al2.deal), ap5: await dealOf('property', ap5.deal) },
      settled, 'a proposal that was not open moved');
    assert.equal((await dealOf('property', ap4.deal)).state, 'proposed', 'a proposal naming somebody else moved');

    // Told: each publisher once per ad, by value.
    assert.deepEqual(await notices(ids.owner),
      [GONE('شقة للبيع في حي الملقا', 'property', ap1.ad), GONE('أسمنت مقاوم للأملاح', 'listing', al1.ad)].sort(byAd));
    assert.deepEqual(await notices(ids.owner2), [GONE(LONG.slice(0, 40), 'property', ap2.ad)]);
    // The leaver's own ad is 0434's: its person named hears 0434's words, once, and nothing of 0435's.
    assert.equal((await dealOf('property', own.deal)).state, 'voided', 'CONTROL: the leaver\'s own ad left the board');
    assert.deepEqual(await notices(ids.other), [VOIDED('عقار من يغادر')]);
    assert.deepEqual(await notices(L), [], 'the leaver was told');
    for (const who of [ids.owner, ids.owner2, ids.other]) {
      for (const r of await notices(who)) assert.ok(!r.title.includes(SECRET_NAME) && !r.body.includes(SECRET_NAME), 'a notice names the account that left');
    }

    // The ad is free: its one open proposal is gone, and the publisher names somebody else at once, on both boards.
    assert.ok(await propose('property', ap1.ad, ids.owner, ids.other));
    assert.ok(await propose('listing', al1.ad, ids.owner, ids.other));
  });
});

describe('V2 a retry, the loader, and a publisher who has left', () => {
  test('a second deletion (the definer, as the person) changes nothing and tells nobody', async () => {
    const L = await mk('يغادر مرتين');
    const p = await proposed('property', { taker: L });
    await clearInboxes([ids.owner]);
    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');
    const once = await dealOf('property', p.deal);
    assert.equal(once.state, 'voided');
    assert.equal((await notices(ids.owner)).length, 1);
    await deleteDirect(L);
    assert.deepEqual(await dealOf('property', p.deal), once);
    assert.equal((await notices(ids.owner)).length, 1, 'a retry told the publisher again');
  });

  test('in ETL mode the open proposals are voided, on both boards, and nobody is told', async () => {
    const L = await mk('محمَّل');
    const p = await proposed('property', { taker: L }), l = await proposed('listing', { taker: L });
    await clearInboxes([ids.owner]);
    await inEtl('SELECT account_delete($1)', [L]);
    assert.deepEqual([(await dealOf('property', p.deal)).state, (await dealOf('listing', l.deal)).state], ['voided', 'voided'],
      'the loader\'s deletion left an open proposal');
    assert.deepEqual(await notices(ids.owner), [], 'the loader wrote news');
  });

  test('a publisher whose account is deleted is not told; a live one in the same deletion is', async () => {
    // Leaving takes a publisher's ads off the boards, and 0434's trigger voids their proposals then: an open proposal of a deleted
    // publisher is a row written by hand, here, after the mark.
    const L = await mk('يغادر بعد ناشره'), G = await mk('ناشر غادر');
    const g = await proposed('property', { owner: G, taker: L, title: 'إعلان ناشر غادر' });
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [G]);
    assert.equal((await dealOf('property', g.deal)).state, 'voided', 'CONTROL: the mark took the ad off and voided its proposal');
    await inEtl("UPDATE property_deals SET state = 'proposed', answered_at = NULL WHERE id = $1", [g.deal]);
    const live = await proposed('property', { taker: L, title: 'إعلان ناشر باقٍ' });
    await clearInboxes([G, ids.owner]);
    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');
    assert.equal((await dealOf('property', g.deal)).state, 'voided');
    assert.deepEqual(await notices(G), [], 'a deleted account was told');
    assert.deepEqual(await notices(ids.owner), [GONE('إعلان ناشر باقٍ', 'property', live.ad)]);
  });
});

// ======================================================================================================================================
// A door in the same moment. Each overlap is MADE and PROVEN: the second party is seen queued on a row lock (pg_locks, not granted) before
// the first commits, so a pass is the order of the locks and not the timing. The timer does not hold the process open.
const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, row: r.rows?.[0] ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
/** Which table's row `pid` is queued for: a waiter takes the row's tuple lock, then waits on the holder's transaction. */
const queuedOn = async (pid) => (await db.query(
  `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
/** A transaction of `who`, started and not finished: the person's own settings are set, and the pid is returned. */
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};

describe('V3 a door on the same proposal in the same moment as the deletion', () => {
  for (const board of ['property', 'listing']) {
    test(`${board}, the deletion first: the publisher's withdrawal waits at the deal, finds it voided, and the publisher is told once`, async () => {
      const L = await mk('يغادر أولًا');
      const p = await proposed(board, { taker: L, title: 'إعلان السباق' });
      await clearInboxes([ids.owner]);
      const leaver = await connect(), publisher = await connect(APP_URL);
      try {
        await asPerson(leaver, L);
        await leaver.query('SELECT account_delete($1)', [L]);          // done, not committed: it holds the deal's row
        const pid = await asPerson(publisher, ids.owner);
        const withdrawing = settle(publisher.query(`SELECT * FROM ${board}_deal_withdraw($1)`, [p.deal]));
        assert.equal(await waitBlocked(pid), true, 'the withdrawal did not wait for the deletion: the overlap was not made');
        assert.deepEqual(await queuedOn(pid), [BOARDS[board].deals], 'the withdrawal waited somewhere other than at the deal');
        await leaver.query('COMMIT');
        const end = await withdrawing;
        await publisher.query('COMMIT');
        assert.deepEqual(end, { ok: true, row: { outcome: 'not_open', deal_state: 'voided' } });
      } finally { await leaver.query('ROLLBACK').catch(() => {}); await publisher.query('ROLLBACK').catch(() => {}); await leaver.end(); await publisher.end(); }
      assert.equal((await dealOf(board, p.deal)).state, 'voided');
      assert.deepEqual(await notices(ids.owner), [GONE('إعلان السباق', board, p.ad)]);
    });
  }

  test('property, the withdrawal first: the deletion waits at the deal, leaves it withdrawn, and tells the publisher nothing', async () => {
    const L = await mk('يغادر ثانيًا');
    const p = await proposed('property', { taker: L, title: 'إعلان سُحب أولًا' });
    await clearInboxes([ids.owner]);
    const publisher = await connect(APP_URL), leaver = await connect();
    try {
      await asPerson(publisher, ids.owner);
      assert.equal((await publisher.query('SELECT * FROM property_deal_withdraw($1)', [p.deal])).rows[0].outcome, 'withdrawn'); // not committed
      const pid = await asPerson(leaver, L);
      const leaving = settle(leaver.query('SELECT account_delete($1)', [L]));
      assert.equal(await waitBlocked(pid), true, 'the deletion did not wait for the withdrawal: the overlap was not made');
      // At the deal, not at the account: the withdrawal's notice to the leaver took the account's row FOR KEY SHARE, which the
      // deletion's FOR NO KEY UPDATE does not wait for, so the deletion is inside its own statements.
      assert.deepEqual(await queuedOn(pid), ['property_deals'], 'the deletion waited somewhere other than at the deal');
      await publisher.query('COMMIT');
      assert.deepEqual(await leaving, { ok: true, row: { account_delete: '' } });
      await leaver.query('COMMIT');
    } finally { await publisher.query('ROLLBACK').catch(() => {}); await leaver.query('ROLLBACK').catch(() => {}); await publisher.end(); await leaver.end(); }
    assert.equal((await dealOf('property', p.deal)).state, 'withdrawn', 'the deletion voided a proposal that had been withdrawn');
    assert.deepEqual(await notices(ids.owner), [], 'the publisher was told of a void that did not happen');
  });

  test('property, a change of the ad first: the deletion waits at the deal and leaves the void the change made', async () => {
    const L = await mk('يغادر بعد الإيقاف');
    const p = await proposed('property', { taker: L, title: 'إعلان أُوقف' });
    await clearInboxes([ids.owner]);
    const publisher = await connect(), leaver = await connect();
    try {
      await asPerson(publisher, ids.owner);
      await publisher.query('UPDATE properties SET is_active = false WHERE id = $1', [p.ad]);  // the trigger voids it: not committed
      const pid = await asPerson(leaver, L);
      const leaving = settle(leaver.query('SELECT account_delete($1)', [L]));
      assert.equal(await waitBlocked(pid), true, 'the deletion did not wait for the change: the overlap was not made');
      assert.deepEqual(await queuedOn(pid), ['property_deals'], 'the deletion waited somewhere other than at the deal');
      await publisher.query('COMMIT');
      assert.equal((await leaving).ok, true);
      await leaver.query('COMMIT');
    } finally { await publisher.query('ROLLBACK').catch(() => {}); await leaver.query('ROLLBACK').catch(() => {}); await publisher.end(); await leaver.end(); }
    assert.equal((await dealOf('property', p.deal)).state, 'voided');
    assert.deepEqual(await notices(ids.owner), [], 'the publisher was told of the void their own change made');
  });

  test('THE WINDOW the header names: a proposal made while the deletion is open stays proposed, and its publisher can withdraw it', async () => {
    const L = await mk('يغادر والطلب يُرسل');
    const ad = await property(ids.owner, 'إعلان النافذة');
    assert.equal((await asApp(L, 'SELECT advert_contact_note($1, $2) AS v', ['property', ad])).rows[0].v, true);
    const th = await thread(ids.owner, L);
    await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
    const leaver = await connect();
    let deal;
    try {
      await asPerson(leaver, L);
      await leaver.query('SELECT account_delete($1)', [L]);          // done, not committed
      // The door reads the person named as live (the deletion is not committed) and waits for nothing: KEY SHARE beside NO KEY UPDATE.
      const r = (await asApp(ids.owner, 'SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [ad, th])).rows[0];
      assert.equal(r.outcome, 'proposed');
      deal = r.deal_id;
      await leaver.query('COMMIT');
    } finally { await leaver.query('ROLLBACK').catch(() => {}); await leaver.end(); }
    assert.ok((await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [L])).rows[0].deleted_at, 'CONTROL: the account left');
    assert.equal((await dealOf('property', deal)).state, 'proposed', 'the window is closed now: update the header and this test');
    assert.deepEqual(await withdraw('property', ids.owner, deal), { outcome: 'withdrawn', deal_state: 'withdrawn' });
  });
});

describe('V4 what was already there: the migration\'s own statements', () => {
  // The statements as the file has them, read from the file. Run here restricted to this test's accounts by ONE counted addition, so
  // another file's rows are never touched, and pinned as text, so the restriction cannot hide a change to what they say.
  const STATEMENTS = ['property_deals', 'listing_deals'].map((t) => `UPDATE ${t} d
   SET state = 'voided', answered_at = greatest(c.deleted_at, d.proposed_at)
  FROM accounts c
 WHERE c.id = d.taker_id AND c.deleted_at IS NOT NULL AND d.state = 'proposed';`);

  test('the open proposals naming an account that left before it are voided at that moment, or at the proposal if later; nobody is told', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    for (const s of STATEMENTS) assert.equal(sql.split(s).length - 1, 1, 'the migration does not hold the statement, exactly once');
    const X = await mk('غادر قبل'), Y = await mk('غادر قبل الطلب'), Z = await mk('باقٍ');
    const x = await proposed('property', { taker: X }), xl = await proposed('listing', { taker: X });
    const y = await proposed('property', { taker: Y }), z = await proposed('listing', { taker: Z });
    const xd = await proposed('property', { taker: X, title: 'مرفوض قبل' });
    assert.equal((await answer('property', X, xd.deal, false)).outcome, 'declined');
    const declined = await dealOf('property', xd.deal);
    // X left AFTER its proposals (a mark, as an account deleted before this migration was: the mark voids nothing of the person named);
    // Y "left" an hour BEFORE its proposal, which only a row written by hand can say.
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [X]);
    const xLeft = (await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [X])).rows[0].deleted_at;
    const yAt = (await db.query('SELECT proposed_at FROM property_deals WHERE id = $1', [y.deal])).rows[0].proposed_at;
    await inEtl("UPDATE accounts SET deleted_at = $2::timestamptz - interval '1 hour' WHERE id = $1", [Y, yAt]);
    assert.equal((await dealOf('property', x.deal)).state, 'proposed', 'CONTROL: the mark left the proposal open');
    await clearInboxes([ids.owner]);
    for (const s of STATEMENTS) {
      const restricted = s.replace("d.state = 'proposed';", "d.state = 'proposed' AND d.taker_id = ANY($1::uuid[]);");
      assert.notEqual(restricted, s);
      await db.query(restricted, [[X, Y, Z]]);
    }
    const at = (d) => ({ state: d.state, answered_at: d.answered_at?.toISOString() ?? null });
    assert.deepEqual(at(await dealOf('property', x.deal)), { state: 'voided', answered_at: xLeft.toISOString() }, 'not voided at the moment it left');
    assert.deepEqual(at(await dealOf('listing', xl.deal)), { state: 'voided', answered_at: xLeft.toISOString() }, 'not voided at the moment it left');
    assert.deepEqual(at(await dealOf('property', y.deal)), { state: 'voided', answered_at: yAt.toISOString() }, 'a void before its proposal');
    assert.deepEqual(await dealOf('property', xd.deal), declined, 'a proposal that was not open moved');
    assert.deepEqual(at(await dealOf('listing', z.deal)), { state: 'proposed', answered_at: null }, 'a live person named was touched');
    assert.deepEqual(await notices(ids.owner), [], 'the statements told somebody');
  });
});

// ======================================================================================================================================
/** Every body `file` gives the function `name`: the text between the dollar quotes of each `CREATE [OR REPLACE] FUNCTION [public.]name(`. */
const bodies = (file, name) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    assert.ok(open, `${file}: no body found after ${name}(`);
    const start = m.index + open.index + open[0].length;
    const end = sql.indexOf(open[1], start);
    assert.ok(end > start, `${file}: the body of ${name} is not closed`);
    out.push(sql.slice(start, end));
  }
  return out;
};
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;

describe('M account_delete is 0428\'s with one counted insertion, and the file says nothing else', () => {
  // ---- the insertion, written here apart from the generator: after 0428's statement, before 0398's block -----------------------------
  const AFTER = '   ORDER BY r.id;\n';
  const block = () => `
  -- ${NUM} (NOTIFY-ALL item 12, G2): the proposals waiting for the leaver's «نعم». Each one still open that names the leaver, on a
  -- property or a good, is voided as a void voids it (0396, 0413): nobody is left to answer it, and its ad is free for another
  -- proposal at once. The publisher of each is told once per ad, by the system, and a tap opens the ad: 0398's words for the other
  -- side of a leaver, and no name. A publisher who has left is not told. The leaver as a PUBLISHER is 0434's: the closing UPDATE of
  -- \`accounts\` takes their ads off the boards, and the void triggers tell each person named.
  -- ONE statement: both UPDATEs run to their end whatever the INSERT reads, so in ETL mode (no news) the proposals are voided all the same.
  WITH voided_properties AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, property_id, property_title),
  voided_listings AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, listing_id, listing_title),
  voided (owner_id, target_type, target_id, title) AS (
    SELECT owner_id, 'property'::notification_target, property_id, property_title FROM voided_properties
    UNION ALL
    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title FROM voided_listings)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT v.owner_id, 'system'::notification_type, 'أُلغي طلب التأكيد',
         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «' || left(v.title, 40) || '». يمكنك اختيار شخص آخر.',
         v.target_type, v.target_id, true
    FROM voided v
    JOIN accounts o ON o.id = v.owner_id AND o.deleted_at IS NULL
   WHERE NOT app_is_etl()
   ORDER BY v.target_type, v.target_id;
`;

  test('the migration\'s body is 0428\'s with the insertion; the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('account_delete', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0428_an_account_that_leaves_withdraws_its_quotes.sql');
    assert.equal(occurrences(earlier.body, AFTER), 1, 'the place of the insertion is not in 0428\'s body exactly once');
    const mine = bodies(FILE, 'account_delete');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], earlier.body.replace(AFTER, AFTER + block()), `${FILE} is not 0428's body plus the one insertion — the restatement changed something else`);
    const last = lastDefinition('account_delete', FILES);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'account_delete' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one account_delete is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });

  test('the file defines account_delete and nothing else, and writes two statements besides', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['account_delete']);
    // What runs at the top level: the function, its grant, and the two statements of V4. No GRANT: the app never calls it.
    const top = sql.replace(/AS \$function\$[\s\S]*?\$function\$;/, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'UPDATE', 'UPDATE']);
  });

  test('the grant is as installed: a security definer of the owner, search_path = public, executable by nobody but the owner', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'account_delete(uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: false, ro: false, public: false });
  });
});
