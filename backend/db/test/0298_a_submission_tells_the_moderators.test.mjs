// منصة مقاولون — 0298: a submission tells the moderators it is waiting (H4b). Who is told and who
// is not, the quarter hour one notice stands for, the edit that sends an item back, the doings that
// are not a submission, and the index the "told already" check reads. Since 0507 the edit that sends an
// item back is told on its own (`BACK`), never ridden on the digest; 0507's own suite holds the rest of it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { seller: '+966552180158', modA: '+966552180159', modB: '+966552180160', revoked: '+966552180161' };
let db, id, cityId, regionId;
let seq = 0;
const TITLE = { listings: 'عروض جديدة بانتظار المراجعة', properties: 'عقارات جديدة بانتظار المراجعة', sponsored_ads: 'إعلانات جديدة بانتظار المراجعة' };
// 0507: a listing sent back to the queue is told under its own title.
const BACK = 'عرض أُعيد إرساله للمراجعة';
/** How many «sent back» notices each fixture account holds. */
async function back() {
  const { rows } = await db.query(
    `SELECT a.phone, count(*)::int AS n FROM notifications n JOIN accounts a ON a.id = n.account_id
      WHERE a.phone = ANY($1) AND n.type = 'system' AND n.by_system AND n.title = $2 GROUP BY 1`, [Object.values(PH), BACK]);
  return Object.fromEntries(Object.entries(PH).map(([k, phone]) => [k, rows.find((r) => r.phone === phone)?.n ?? 0]));
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await cleanup();
  id = {};
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مراجع', true) RETURNING id", [phone])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [id.modA, id.modB]);
  await db.query('INSERT INTO moderators (account_id, revoked_at) VALUES ($1, now())', [id.revoked]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
});
async function cleanup() {
  await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
}
after(async () => { if (db) await cleanup(); await db?.end(); });

/** Runs `fn` as `who` (app.account_id) — the actor a door would set. */
async function as(who, fn, etl = false) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who ?? '']);
    if (etl) await db.query("SELECT set_config('app.role', 'etl', true)");
    const out = await fn();
    await db.query('COMMIT');
    return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const listing = (owner, wanted = false, actor = owner, etl = false) => as(actor, async () => {
  const l = (await db.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
     VALUES ($1, $2, 'أسمنت للبيع هنا', 'cement', $3, $4, 'كيس', 10) RETURNING id`,
    [owner, `tell-${process.pid}-${++seq}`, wanted ? 'wantedBuy' : 'sale', wanted ? 'wanted' : 'sale'])).rows[0].id;
  if (!wanted) await db.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')", [l]);
  return l;
}, etl);
const property = (owner) => as(owner, async () => {
  const p = (await db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry)
     VALUES ($1, $2, 'فيلا للبيع في الحي', 'villa', 'sale', 'sale', '7200123', (now() + interval '1 year')::date) RETURNING id`,
    [owner, `tell-p-${process.pid}-${++seq}`])).rows[0].id;
  await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
    ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p]);
  return p;
});
const announcement = (owner) => as(owner, async () => (await db.query(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
   VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`,
  [owner, `tell-a-${process.pid}-${++seq}`, cityId, regionId])).rows[0].id);
/** How many of each kind's notice each fixture account holds. */
async function told() {
  const { rows } = await db.query(
    `SELECT a.phone, n.title, count(*)::int AS n FROM notifications n JOIN accounts a ON a.id = n.account_id
      WHERE a.phone = ANY($1) AND n.type = 'system' AND n.by_system GROUP BY 1, 2`, [Object.values(PH)]);
  const out = {};
  for (const [who, phone] of Object.entries(PH)) {
    out[who] = Object.fromEntries(Object.entries(TITLE).map(([k, t]) => [k, rows.find((r) => r.phone === phone && r.title === t)?.n ?? 0]));
  }
  return out;
}
const quarterHourAgo = () => db.query(
  "UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = ANY($1) AND by_system AND type = 'system'",
  [[id.modA, id.modB, id.revoked, id.seller]]);
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[id.modA, id.modB, id.revoked, id.seller]]);

describe('0298 a submission tells the moderators', () => {
  test('born pending: each live moderator is told once — the revoked one is not, nor the seller — and the notice is the system\'s, pointing at no one item', async () => {
    await fresh();
    await listing(id.seller);
    const t = await told();
    assert.deepEqual([t.modA.listings, t.modB.listings, t.revoked.listings, t.seller.listings], [1, 1, 0, 0]);
    const n = (await db.query(
      "SELECT type::text, by_system, actor_id, target_type, target_id, body FROM notifications WHERE account_id = $1 AND title = $2", [id.modA, TITLE.listings])).rows[0];
    assert.deepEqual([n.type, n.by_system, n.actor_id, n.target_type, n.target_id], ['system', true, null, null, null]);
    assert.match(n.body, /قائمة العروض/);
  });

  test('within the quarter hour the next one rides that notice; another kind is its own; past it, a new one', async () => {
    await fresh();
    await listing(id.seller); await listing(id.seller);
    await property(id.seller);
    await announcement(id.seller);
    let t = await told();
    assert.deepEqual(t.modA, { listings: 1, properties: 1, sponsored_ads: 1 }, 'one of each kind, however many arrived');
    assert.deepEqual(t.modB, { listings: 1, properties: 1, sponsored_ads: 1 });
    await quarterHourAgo();
    await listing(id.seller);
    t = await told();
    assert.equal(t.modA.listings, 2, 'a quarter hour on, the next submission was not told');
  });

  test('an edit sends it back and they are told; a decision, a withdrawal, the ETL\'s load, and the account that submitted or acted are not', async () => {
    await fresh();
    const l = await listing(id.seller);
    await quarterHourAgo();
    // A decision is not a submission.
    await as(id.modB, () => db.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [l]));
    assert.equal((await told()).modA.listings, 1, 'an approval told the moderators');
    // THE SELLER'S EDIT: `trg_listings_publish` puts it back to pending — a BEFORE trigger, which
    // is why this is an UPDATE trigger and not `UPDATE OF status`.
    await as(id.seller, () => db.query("UPDATE listings SET title = 'أسمنت مقاوم للبيع' WHERE id = $1", [l]));
    assert.equal((await db.query('SELECT status::text AS s FROM listings WHERE id = $1', [l])).rows[0].s, 'pending');
    // 0507: told on its own, and the digest left as it was.
    assert.deepEqual([(await back()).modA, (await told()).modA.listings], [1, 1], 'a listing sent back for review told nobody');
    await quarterHourAgo();
    // Withdrawn while waiting: still pending, not a return to the queue.
    await as(id.seller, () => db.query('UPDATE listings SET deleted_at = now() WHERE id = $1', [l]));
    // The ETL's load.
    await listing(id.seller, true, id.seller, true);
    assert.deepEqual([(await back()).modA, (await told()).modA.listings], [1, 1], 'a withdrawal or the ETL told the moderators');
    // A moderator's own submission: the other is told, they are not.
    await listing(id.modA);
    const t = await told();
    assert.deepEqual([t.modA.listings, t.modB.listings], [1, 2]);
    // A moderator putting an item back in the queue is not told of their own doing.
    await quarterHourAgo();
    const m = await listing(id.seller, true);
    await fresh();
    await as(id.modA, () => db.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [m]));
    await as(id.modA, () => db.query("UPDATE listings SET status = 'pending' WHERE id = $1", [m]));
    const u = await back();
    assert.deepEqual([u.modA, u.modB], [0, 1]);
  });

  test('"told already" reads the few RECENT system notices — not a moderator\'s whole inbox, and not a month of old ones', async () => {
    await fresh();
    // NON-DEGENERATE, IN BOTH DIRECTIONS. Three thousand ordinary notices in the inbox, which the
    // partial index leaves out — that proves the predicate. And three hundred OLD notices of the
    // very title the check looks for, sixteen minutes and older, which the partial index HOLDS —
    // that proves the created_at range is what bounds the read, which the first version of this
    // fixture (no system notices at all, an empty index) never did (mokawlon-c8, H4b).
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, created_at)
       SELECT $1, 'newMessage', 'رسالة', 'نص', now() - (g || ' minutes')::interval FROM generate_series(1, 3000) g`, [id.modA]);
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, by_system, created_at)
       SELECT $1, 'system', $2, 'نص', true, now() - interval '16 minutes' - (g || ' minutes')::interval
         FROM generate_series(1, 300) g`, [id.modA, TITLE.listings]);
    await db.query('ANALYZE notifications');
    // POSITIVE CONTROL: the index really holds the old ones before the plan is read.
    assert.equal((await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND type = 'system' AND by_system AND title = $2`,
      [id.modA, TITLE.listings])).rows[0].n, 300);
    // THE INDEX'S SHAPE, not its name: a same-name index without created_at answers "Index Name" and
    // "Actual Rows" while reading every old notice — rows RETURNED are not rows EXAMINED (H4a-1), and
    // an index NAME is not an index SHAPE (mokawlon-c8, H4b-1). Refused by its definition first.
    const { rows: [{ indexdef }] } = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'notifications_system_recent'");
    assert.match(indexdef, /\(account_id, title, created_at\) WHERE \(by_system AND \(type = 'system'::notification_type\)\)/,
      `notifications_system_recent is not the shape the check reads: `);
    const plan = (await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT 1 FROM notifications n
        WHERE n.account_id = $1 AND n.type = 'system' AND n.by_system
          AND n.title = $2 AND n.created_at > now() - interval '15 minutes'`, [id.modA, TITLE.listings])).rows[0]['QUERY PLAN'][0].Plan;
    const nodes = []; (function walk(x) { nodes.push(x); (x.Plans ?? []).forEach(walk); })(plan);
    const scan = nodes.find((x) => x['Relation Name'] === 'notifications');
    assert.equal(scan['Index Name'], 'notifications_system_recent', `the check read notifications by ${scan['Node Type']}`);
    assert.equal(scan['Actual Rows'], 0);
    assert.equal(scan['Rows Removed by Filter'] ?? 0, 0,
      'the check examined old notices the index should have kept it from — the range is not in the index');
    await fresh();
  });

  test('nobody calls the trigger function', async () => {
    const g = (await db.query(`SELECT
      has_function_privilege('mokawlon_app', 'trg_submission_tells_moderators()', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'trg_submission_tells_moderators()', 'EXECUTE') AS worker,
      has_function_privilege('mokawlon_ro', 'trg_submission_tells_moderators()', 'EXECUTE') AS ro`)).rows[0];
    assert.deepEqual(g, { app: false, worker: false, ro: false });
  });
});
