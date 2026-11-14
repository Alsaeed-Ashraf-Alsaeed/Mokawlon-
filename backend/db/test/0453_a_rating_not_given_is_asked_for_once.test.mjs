// منصة مقاولون — 0453: a rating not given is asked for once (owner, 14 Nov 2026: «Remind people to rate … One push about 3 days
// later («لم تقيّم بعد…»), sent once»). The worker's sweep `rating_reminders_sweep` reminds each party of an ended hire, and the
// person who took a property or a good, who may rate and has not, three to ten days on, once. Hires and goods deals are made
// through their doors; the clock is then moved back in ETL mode, the one way a test can make a thing end days ago. Each notice
// is read in the RECEIVER's inbox by value.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const TAG = `q453-${process.pid}-`;
const KEYS = ['customer', 'contractor', 'second', 'owner', 'taker'];
const ids = {};
let db, app, worker, n = 0;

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
  await inEtl(`DELETE FROM rating_reminders WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE $1)`, [`${TAG}%`]);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
}
const sweep = async () => Number((await db.query('SELECT rating_reminders_sweep(200) AS n')).rows[0].n);
/** The reminders in `who`'s inbox, by value. */
const reminders = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 AND title = 'لم تقيّم بعد' ORDER BY created_at, id`, [who])).rows;

/** A hire through the customer's door (0389's), on a project of `type` (null: none). `{ req, eng }`. */
async function hired({ customer = ids.customer, contractor = ids.contractor, type = 'structure' } = {}) {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, project_type_key)
    VALUES ($1, $2, 'ترميم واجهة منزل', 'open', now(), now(), $3) RETURNING id`, [customer, `q453-${process.pid}-${++n}`, type])).rows[0].id;
  const quote = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [quote]);
  const eng = (await db.query('SELECT id FROM engagements WHERE request_id = $1 AND contractor_id = $2', [req, contractor])).rows[0].id;
  return { req, eng, quote };
}
/** The hire ended `days` ago, done (or cancelled). */
const ended = (eng, days, how = 'completed') => inEtl(
  how === 'completed'
    ? `UPDATE engagements SET completed_at = now() - $2::numeric * interval '1 day' WHERE id = $1`
    : `UPDATE engagements SET cancelled_at = now() - $2::numeric * interval '1 day', cancelled_by = customer_id WHERE id = $1`, [eng, days]);
const label = async (key) => (await db.query('SELECT label FROM project_types WHERE key = $1', [key])).rows[0].label;
const CUSTOMER_ASK = 'كيف كان أداء المقاول؟ تقييمك يساعد غيرك على الاختيار.';
const CONTRACTOR_ASK = 'كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.';
const reminder = (body, target_type, target_id) =>
  ({ type: 'system', title: 'لم تقيّم بعد', body, opens: null, target_type, target_id, actor_id: null, by_system: true });

/** A live goods listing of `owner`, contacted by `taker` through the app, in a thread of theirs. */
async function listing(title = 'أسمنت مقاوم للكبريتات') {
  const tag = `${process.pid}-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [ids.owner, `q453-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q453-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
/** A goods deal confirmed through its doors (0413's), then moved `days` back. `{ ad, deal, th }`. */
async function goodTaken(days, title) {
  const ad = await listing(title);
  assert.equal((await asApp(ids.taker, 'SELECT advert_contact_note($1, $2) AS v', ['listing', ad])).rows[0].v, true);
  const th = await thread(ids.owner, ids.taker);
  const p = (await asApp(ids.owner, 'SELECT * FROM listing_deal_propose($1, $2)', [ad, th])).rows[0];
  assert.equal(p.outcome, 'proposed', JSON.stringify(p));
  const a = (await asApp(ids.taker, 'SELECT * FROM listing_deal_answer($1, $2)', [p.deal_id, true])).rows[0];
  assert.equal(a.outcome, 'confirmed', JSON.stringify(a));
  await inEtl("UPDATE listing_deals SET answered_at = now() - $2::numeric * interval '1 day', proposed_at = now() - ($2::numeric + 1) * interval '1 day' WHERE id = $1", [p.deal_id, days]);
  return { ad, deal: p.deal_id, th };
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
  for (const k of ['contractor', 'second']) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });
beforeEach(async () => {
  // Every earlier case's due rows are told by the sweep before this one starts, so a case reads only what it made: the accounts
  // a case deleted come back FIRST, or what they kept from being told would be told in the next case.
  await inEtl(`UPDATE accounts SET deleted_at = NULL WHERE id IN (${mine})`);
  await sweep();
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
});

describe('0453 an ended hire asks both sides, once', () => {
  test('done four days ago, nobody rated: each side its own words, opening the project; a second round tells nobody', async () => {
    const { req, eng } = await hired();
    await ended(eng, 4);
    const told = await sweep();
    assert.ok(told >= 2, `the round told ${told}`);
    const name = await label('structure');
    assert.deepEqual(await reminders(ids.customer), [reminder(`انتهى مشروع «${name}». ${CUSTOMER_ASK}`, 'request', req)]);
    assert.deepEqual(await reminders(ids.contractor), [reminder(`انتهى مشروع «${name}». ${CONTRACTOR_ASK}`, 'request', req)]);
    // Once: the next round, and the one after, find both recorded.
    await sweep(); await sweep();
    assert.equal((await reminders(ids.customer)).length, 1, 'the customer was asked twice');
    assert.equal((await reminders(ids.contractor)).length, 1, 'the contractor was asked twice');
    assert.deepEqual((await db.query('SELECT kind, account_id FROM rating_reminders WHERE thing_id = $1 ORDER BY account_id', [eng])).rows,
      [{ kind: 'hire', account_id: ids.customer }, { kind: 'hire', account_id: ids.contractor }].sort((x, y) => (x.account_id < y.account_id ? -1 : 1)));
  });

  test('cancelled four days ago is ended too; a project with no type says «انتهى المشروع.»', async () => {
    const { req, eng } = await hired({ type: null });
    await ended(eng, 4, 'cancelled');
    await sweep();
    assert.deepEqual(await reminders(ids.customer), [reminder(`انتهى المشروع. ${CUSTOMER_ASK}`, 'request', req)]);
    assert.deepEqual(await reminders(ids.contractor), [reminder(`انتهى المشروع. ${CONTRACTOR_ASK}`, 'request', req)]);
  });

  test('a side that already rated is not asked; the other still is', async () => {
    const { req, eng } = await hired();
    await ended(eng, 4);
    await asApp(ids.customer, 'SELECT review_write($1, $2, $3, $4) AS id', [ids.contractor, req, 5, 'عمل متقن']);
    await sweep();
    assert.deepEqual(await reminders(ids.customer), [], 'the customer rated already');
    assert.equal((await reminders(ids.contractor)).length, 1, 'CONTROL: the contractor, who did not, is asked');
  });

  test('not before three days, not after ten, and never a live hire', async () => {
    for (const days of [2, 11]) {
      const { eng } = await hired();
      await ended(eng, days);
    }
    await hired(); // live
    await sweep();
    assert.deepEqual([await reminders(ids.customer), await reminders(ids.contractor)], [[], []]);
    // CONTROL: the same hire moved into the window is asked.
    const { eng } = await hired();
    await ended(eng, 3.5);
    await sweep();
    assert.deepEqual([(await reminders(ids.customer)).length, (await reminders(ids.contractor)).length], [1, 1]);
  });

  test('a deleted account is asked nothing, and its counterpart is not asked to rate nobody', async () => {
    const { eng } = await hired();
    await ended(eng, 4);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.contractor]);
    await sweep();
    assert.deepEqual([await reminders(ids.customer), await reminders(ids.contractor)], [[], []]);
  });

  test('a customer is asked about their LATEST hire on a project, the one the button rates; the older contractor still is', async () => {
    const first = await hired();
    // The second contractor's quote, then the customer un-hires the first and hires the second, through the doors (0324).
    await asApp(ids.customer, "SELECT application_decide($1, 'pending')", [first.quote]);
    const quote = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 900) RETURNING id`,
      [first.req, ids.second])).rows[0].id;
    await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [quote]);
    const states = (await db.query(
      `SELECT contractor_id, cancelled_at IS NOT NULL AS cancelled, completed_at IS NOT NULL AS done FROM engagements WHERE request_id = $1`, [first.req])).rows;
    assert.deepEqual(new Set(states.map((r) => `${r.contractor_id === ids.contractor ? 'first' : 'second'}:${r.cancelled}:${r.done}`)),
      new Set(['first:true:false', 'second:false:false']), 'CONTROL: the first un-hired, the second live');
    await ended(first.eng, 4, 'cancelled');
    await sweep();
    assert.deepEqual(await reminders(ids.customer), [], 'the customer\'s button rates the live hire, which has not ended');
    assert.equal((await reminders(ids.contractor)).length, 1, 'the un-hired contractor rates their customer');
  });
});

describe('0453 a confirmed goods or property deal asks the person who took it, once', () => {
  test('a good taken four days ago: the taker is asked in the deal\'s chat, the publisher is not; once', async () => {
    const { th } = await goodTaken(4, 'أسمنت مقاوم للكبريتات');
    await sweep(); await sweep();
    assert.deepEqual(await reminders(ids.taker),
      [reminder('تم الاتفاق على «أسمنت مقاوم للكبريتات». كيف كان التعامل مع البائع؟ تقييمك يظهر للجميع ويساعدهم.', 'chat', th)]);
    assert.deepEqual(await reminders(ids.owner), [], 'the publisher does not rate the taker');
  });

  test('a good already rated is not asked about; too early is not asked yet', async () => {
    const { deal } = await goodTaken(4);
    const r = (await asApp(ids.taker, 'SELECT * FROM listing_review_write($1, $2, $3)', [deal, 4.5, ''])).rows[0];
    assert.equal(r.outcome, 'written');
    await goodTaken(1);
    await sweep();
    assert.deepEqual(await reminders(ids.taker), []);
  });

  test('a property taken four days ago, with no chat between them: the taker is asked on the property itself', async () => {
    let prop;
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      const city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
      prop = (await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
         VALUES ($1, $2, 'فيلا في حي النرجس', 'villa', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
         RETURNING id`, [ids.owner, `q453-p-${process.pid}-${++n}`, city])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [prop]);
      await db.query(
        `INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
         VALUES ($1, $2, $3, 'فيلا في حي النرجس', 'confirmed', now() - interval '5 days', now() - interval '4 days')`, [prop, ids.owner, ids.contractor]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    const [lo, hi] = [ids.owner, ids.contractor].sort();
    assert.equal((await db.query('SELECT count(*)::int AS n FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi])).rows[0].n, 0,
      'CONTROL: the pair has no chat');
    await sweep();
    assert.deepEqual(await reminders(ids.contractor),
      [reminder('تم الاتفاق على «فيلا في حي النرجس». كيف كان التعامل مع المعلن؟ تقييمك يظهر للجميع ويساعدهم.', 'property', prop)]);
    assert.deepEqual(await reminders(ids.owner), [], 'the publisher is not asked');
  });

  test('a property taken four days ago by somebody the publisher has a chat with: the taker is asked in that chat', async () => {
    const th = await thread(ids.owner, ids.taker);
    let prop;
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      const city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
      prop = (await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
         VALUES ($1, $2, 'شقة في حي الملقا', 'apartment', 'sale', 'sale', $3, 700000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
         RETURNING id`, [ids.owner, `q453-p-${process.pid}-${++n}`, city])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [prop]);
      await db.query(
        `INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
         VALUES ($1, $2, $3, 'شقة في حي الملقا', 'confirmed', now() - interval '5 days', now() - interval '4 days')`, [prop, ids.owner, ids.taker]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    await sweep();
    assert.deepEqual(await reminders(ids.taker),
      [reminder('تم الاتفاق على «شقة في حي الملقا». كيف كان التعامل مع المعلن؟ تقييمك يظهر للجميع ويساعدهم.', 'chat', th)]);
  });
});

describe('0453 the sweep is the worker\'s alone', () => {
  test('the worker may run it; the app may not, signed in or not', async () => {
    assert.equal(typeof Number((await worker.query('SELECT rating_reminders_sweep(10) AS n')).rows[0].n), 'number');
    for (const who of [ids.customer, null]) {
      await assert.rejects(() => asApp(who, 'SELECT rating_reminders_sweep(10)'), (e) => e.code === '42501', String(who));
    }
    await assert.rejects(() => app.query('SELECT * FROM rating_reminders'), (e) => e.code === '42501', 'the app reads the record');
  });
});
