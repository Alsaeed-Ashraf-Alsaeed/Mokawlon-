// منصة مقاولون — 0394 (NOTIFY-ALL B1): an approved property, listing or sponsored ad whose run ended tells its owner, once
// per run, through `ended_runs_tell_owners` (the worker's sweep). Rows are written the way the loader writes them (ETL
// mode: the publish guards stand aside) so a run can end an hour ago; the sweep is then called as the owner role, which is
// `app_is_system()` too, and as the worker and the app for who may call it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const TAG = 'q14-run-ended-';
const KEYS = ['owner', 'quiet', 'gone', 'batch', 'suspended'];
let db, app, worker, ids = {}, city;
async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  for (const [t, c] of [['properties', 'owner_id'], ['listings', 'owner_id'], ['sponsored_ads', 'publisher_id']]) {
    await inEtl(`DELETE FROM run_end_notices WHERE advert_id IN (SELECT id FROM ${t} WHERE ${c} IN (${mine}))`, [`${TAG}%`]);
    await inEtl(`DELETE FROM ${t} WHERE ${c} IN (${mine})`, [`${TAG}%`]);
  }
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
  for (const k of KEYS) {
    ids[k] = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, k])).rows[0].id;
  }
  await db.query('COMMIT');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

let n = 0;
/** One advert of `kind`, approved with its run ending `ends` (a SQL timestamp expression), written the way the loader writes. */
async function advert(kind, { owner = ids.owner, title = 'عمارة سكنية', ends = "now() - interval '1 hour'", status = 'approved',
                              deleted = false, deal = null } = {}) {
  const slug = `q14-${kind}-${process.pid}-${++n}`;
  const exp = ends;
  if (kind === 'property') {
    // Three photos before the approval (the floor, 0080): written pending with its photos, then made what the case needs.
    // (the floor is checked at COMMIT, so the row and its photos are one transaction)
    let id;
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      id = (await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                                 ad_license_number, ad_license_expiry)
         VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
         RETURNING id`, [owner, slug, title, city])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    await inEtl(
      `UPDATE properties SET status = $2::moderation_status, reviewed_at = now(), expires_at = ${exp}, deleted_at = ${deleted ? 'now()' : 'NULL'},
              deal_status = COALESCE($3::property_deal_status, 'available') WHERE id = $1`, [id, status, deal]);
    return id;
  }
  if (kind === 'listing') {
    // One photo at COMMIT (the floor): the row and its photo are one transaction.
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      const id = (await db.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity, status, reviewed_at, expires_at,
                               deleted_at, deal_status)
         VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 1, $4::moderation_status, now(), ${exp}, ${deleted ? 'now()' : 'NULL'},
                 COALESCE($5::listing_deal_status, 'available')) RETURNING id`,
        [owner, slug, title, status, deal])).rows[0].id;
      await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')`, [id]);
      await db.query('COMMIT');
      return id;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  }
  return (await inEtl(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, status, reviewed_at, is_active,
                                expires_at, deleted_at)
     VALUES ($1, $2, $3, 'تفاصيل', 'offering', $4, '1000 ريال', 100, $5::moderation_status, now(), true, ${exp}, ${deleted ? 'now()' : 'NULL'}) RETURNING id`,
    [owner, slug, title, city, status])).rows[0].id;
}
const TABLE = { property: 'properties', listing: 'listings', sponsoredAd: 'sponsored_ads' };
const sweep = async (as = db, limit = 200) => Number((await as.query('SELECT ended_runs_tell_owners($1) AS n', [limit])).rows[0].n);
/** Sweep until it answers 0, as the worker does. */
const drain = async (as = db, limit = 200) => { let total = 0; for (let i = 0; i < 80; i++) { const k = await sweep(as, limit); total += k; if (k === 0) break; } return total; };
const told = async (account, target) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND ($2::uuid IS NULL OR target_id = $2) ORDER BY id`, [account, target ?? null])).rows;
const noticesOf = async (id) => (await db.query('SELECT count(*)::int AS n FROM run_end_notices WHERE advert_id = $1', [id])).rows[0].n;

describe('0394 an ended run tells its owner, once per run', () => {
  test('each kind: an approved advert whose run ended an hour ago tells its owner — the board\'s own type, opening the advert, the system\'s doing; the second sweep tells nothing', async () => {
    const p = await advert('property', { title: 'عمارة سكنية في حي الملقا' });
    const l = await advert('listing', { title: 'أسمنت أبيض' });
    const s = await advert('sponsoredAd', { title: 'عزل أسطح بالرياض' });
    await drain();
    assert.deepEqual(await told(ids.owner, p), [{ type: 'propertyUpdate', title: 'انتهت مدة عرض عقارك',
      // 0549 (legal issue 6): a published property advertisement is not edited, so its owner deletes it and adds a new one.
      body: 'انتهت مدة عرض «عمارة سكنية في حي الملقا» فتوقف ظهوره — الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا ليُعرض من جديد.',
      target_type: 'property', target_id: p, actor_id: null, by_system: true }]);
    assert.deepEqual(await told(ids.owner, l), [{ type: 'listingUpdate', title: 'انتهت مدة عرض إعلانك في السوق',
      body: 'انتهت مدة عرض «أسمنت أبيض» فتوقف ظهوره — عدّله وأعد إرساله ليُعرض من جديد.',
      target_type: 'listing', target_id: l, actor_id: null, by_system: true }]);
    assert.deepEqual(await told(ids.owner, s), [{ type: 'sponsoredAdUpdate', title: 'انتهت مدة عرض إعلانك المموّل',
      body: 'انتهت مدة عرض «عزل أسطح بالرياض» فتوقف ظهوره — أعد نشره ليُعرض من جديد.',
      target_type: 'sponsoredAd', target_id: s, actor_id: null, by_system: true }]);
    assert.equal(await sweep(), 0, 'a second sweep told somebody again');
    assert.equal((await told(ids.owner)).length, 3);
  });

  test('ONCE PER RUN, for each kind: the notice deleted, the sweep again: nothing; a renewed run that ends again is told again', async () => {
    for (const kind of ['property', 'listing', 'sponsoredAd']) {
      const p = await advert(kind, { owner: ids.batch });
      await drain();
      assert.equal((await told(ids.batch, p)).length, 1, `${kind}: the first end told nobody`);
      await db.query('DELETE FROM notifications WHERE account_id = $1', [ids.batch]);
      await drain();
      assert.equal((await told(ids.batch, p)).length, 0, `${kind}: the inbox was taken for the memory: a deleted notice was told again`);
      // The approval sets a new run; it ends too.
      await inEtl(`UPDATE ${TABLE[kind]} SET expires_at = now() + interval '30 days' WHERE id = $1`, [p]);
      await drain();
      assert.equal((await told(ids.batch, p)).length, 0, `${kind}: a running advert was told`);
      await inEtl(`UPDATE ${TABLE[kind]} SET expires_at = now() - interval '2 minutes' WHERE id = $1`, [p]);
      await drain();
      assert.equal((await told(ids.batch, p)).length, 1, `${kind}: the second run's end told nobody`);
      assert.equal(await noticesOf(p), 2, `${kind}: the record is one per run`);
    }
  });

  test('NOT TOLD, for each kind: pending, rejected, deleted, closed or sold, an owner suspended or gone, still running, never ending, ended eight days ago', async () => {
    const DEAL = { property: 'closed', listing: 'sold' };   // a sponsored ad has no deal
    const REASONS = {
      pending: { owner: ids.quiet, status: 'pending' },
      rejected: { owner: ids.quiet, status: 'rejected' },
      deletedRow: { owner: ids.quiet, deleted: true },
      running: { owner: ids.quiet, ends: "now() + interval '10 days'" },
      neverEnding: { owner: ids.quiet, ends: 'NULL' },
      endedEightDaysAgo: { owner: ids.quiet, ends: "now() - interval '8 days'" },
      ownerSuspended: { owner: ids.suspended },
      ownerGone: { owner: ids.gone },
    };
    // `owner_visible` is a stored copy of the owner's state (0205), so a hidden advert is made by suspending its owner:
    // the row is written while the owner is suspended, and the trigger sets the copy.
    await db.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '30 days' WHERE id = $1`, [ids.suspended]);
    const cases = {};
    for (const kind of ['property', 'listing', 'sponsoredAd']) {
      for (const [reason, over] of Object.entries(REASONS)) cases[`${kind}/${reason}`] = await advert(kind, over);
      if (DEAL[kind]) cases[`${kind}/dealClosed`] = await advert(kind, { owner: ids.quiet, deal: DEAL[kind] });
    }
    for (const kind of ['property', 'listing', 'sponsoredAd']) {
      assert.equal((await db.query(`SELECT owner_visible FROM ${TABLE[kind]} WHERE id = $1`, [cases[`${kind}/ownerSuspended`]])).rows[0].owner_visible, false,
        `the fixture of ${kind} is not hidden, so the case proves nothing`);
    }
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
    // Deleting the account hides its adverts by itself (owner_visible), which would make the sweep's own account check
    // redundant here; the copy is put back to "visible" (the lag the check defends against) so that the check is what is tested.
    for (const t of Object.values(TABLE)) {
      await inEtl(`UPDATE ${t} SET owner_visible = true WHERE ${t === 'sponsored_ads' ? 'publisher_id' : 'owner_id'} = $1`, [ids.gone]);
      assert.equal((await db.query(`SELECT bool_and(owner_visible) AS v FROM ${t} WHERE ${t === 'sponsored_ads' ? 'publisher_id' : 'owner_id'} = $1`, [ids.gone])).rows[0].v, true,
        `the fixture of ${t} is hidden by the deletion, so the account check is not what is tested`);
    }
    try {
      await drain();
      const byId = Object.fromEntries(Object.entries(cases).map(([k, id]) => [id, k]));
      for (const who of ['quiet', 'gone', 'suspended']) {
        assert.deepEqual((await told(ids[who])).map((x) => byId[x.target_id] ?? x.target_id), [], `an advert that has no run to end was told (${who})`);
      }
      for (const [k, id] of Object.entries(cases)) assert.equal(await noticesOf(id), 0, `${k} has a record`);
    } finally {
      await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.gone]);
      await db.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [ids.suspended]);
    }
    // CONTROL: the quiet owner's rows are the right shape — the same rows with the one reason removed ARE told, and the
    // edge of the window is inside it (a run that ended 6 days 23 hours ago).
    for (const kind of ['property', 'listing', 'sponsoredAd']) {
      const ok = await advert(kind, { owner: ids.quiet });
      const edge = await advert(kind, { owner: ids.quiet, ends: "now() - interval '6 days 23 hours'" });
      await drain();
      assert.equal((await told(ids.quiet, ok)).length, 1, `CONTROL: a plain ended ${kind} run of this owner was not told, so the cases above prove nothing`);
      assert.equal((await told(ids.quiet, edge)).length, 1, `a ${kind} run that ended six days ago was not told`);
    }
  });

  test('THE WORKER\'S ALONE: the app is refused, the worker runs it; the record is closed to every login', async () => {
    await assert.rejects(() => app.query('SELECT ended_runs_tell_owners(1)'), (e) => e.code === '42501');
    const p = await advert('property', { owner: ids.batch, title: 'يُقال بالعامل' });
    assert.ok(await sweep(worker) >= 1, 'the worker\'s sweep told nobody');
    assert.equal((await told(ids.batch, p)).length, 1);
    // The record is the definer's: the table is closed to every login but the owner's.
    await assert.rejects(() => worker.query('SELECT 1 FROM run_end_notices LIMIT 1'), (e) => e.code === '42501');
    await assert.rejects(() => app.query('SELECT 1 FROM run_end_notices LIMIT 1'), (e) => e.code === '42501');
  });

  test('TWO SWEEPS AT ONCE tell once: the second, held on the first\'s uncommitted record, tells nothing when it is released', async () => {
    const p = await advert('property', { owner: ids.batch, title: 'لا يُقال مرتين' });
    // The first sweep, its transaction held open: its record of the run is written and not yet visible to anybody else.
    await worker.query('BEGIN');
    // A connection of its own to watch with: `db` is busy with the second sweep, and the app role cannot read another role's activity.
    const watcher = new pg.Client({ connectionString: OWNER_URL }); await watcher.connect();
    let second;
    try {
      await worker.query('SELECT ended_runs_tell_owners(200)');
      // The second reads the same advert as not yet told, and waits on the first's key (ON CONFLICT DO NOTHING). Wait until it is
      // seen waiting, so the overlap is measured and not hoped for.
      second = sweep(db);
      let waiting = false;
      for (let i = 0; i < 100 && !waiting; i++) {
        waiting = (await watcher.query(`SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%ended_runs_tell_owners%' AND pid <> pg_backend_pid()`)).rowCount > 0;
        if (!waiting) await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(waiting, 'the second sweep never waited on the first, so the overlap was not made and this proves nothing');
    } finally { await worker.query('COMMIT'); await watcher.end(); }
    await second;
    assert.equal((await told(ids.batch, p)).length, 1, 'two sweeps at once told the owner twice');
    assert.equal(await noticesOf(p), 1);
  });

  test('A BATCH IS A LIMIT PER KIND, and the worker\'s loop (until 0) tells every one', async () => {
    const kinds = ['property', 'listing', 'sponsoredAd'];
    const mine = {};
    for (const k of kinds) mine[k] = [await advert(k, { owner: ids.batch }), await advert(k, { owner: ids.batch }), await advert(k, { owner: ids.batch })];
    await db.query('DELETE FROM notifications WHERE account_id = $1', [ids.batch]);
    await sweep(db, 1);
    for (const k of kinds) {
      const first = (await told(ids.batch)).filter((x) => mine[k].includes(x.target_id)).length;
      assert.ok(first <= 1, `a limit of 1 told ${first} of the ${k} adverts`);
    }
    await assert.rejects(() => db.query('SELECT ended_runs_tell_owners(0)'), (e) => e.code === '22023');
    await assert.rejects(() => db.query('SELECT ended_runs_tell_owners(NULL)'), (e) => e.code === '22023');
    // The worker's loop, a row at a time: it ends at the first answer of 0, so a sweep that picks the SAME told rows again
    // (the record not consulted when choosing) answers 0 with the later ones untold — head-of-line blocking.
    await drain(db, 1);
    for (const k of kinds) {
      assert.equal((await told(ids.batch)).filter((x) => mine[k].includes(x.target_id)).length, 3, `the loop did not reach every ${k}`);
    }
  });

  test('THE CHOICE IS SERVED BY AN INDEX of each table: the function writes the index\'s predicate verbatim, and the index serves that shape with sequential scans priced out', async () => {
    // Two halves, because a plan on this table of a few rows says nothing about the join order a table of millions chooses (measured
    // there, in the migration's header: 3,500 buffers down to 214): (1) the function carries, for each table, the clause the partial
    // index carries, and the window and the order the index is built in; (2) that shape, asked of the table with sequential scans
    // priced out ("cannot" and not "chose not to"), is answered by the index, with no sort.
    const def = (await db.query("SELECT pg_get_functiondef('ended_runs_tell_owners(int)'::regprocedure) AS d")).rows[0].d;
    for (const [table, al, index] of [['properties', 'p', 'properties_run_end'], ['listings', 'l', 'listings_run_end'], ['sponsored_ads', 's', 'sponsored_ads_run_end']]) {
      for (const clause of [`${al}.status = 'approved'`, `${al}.deleted_at IS NULL`, `${al}.expires_at <= now()`,
                            `${al}.expires_at > now() - interval '7 days'`, `ORDER BY ${al}.expires_at, ${al}.id`]) {
        assert.ok(def.includes(clause), `${table}: the function no longer carries «${clause}», which ${index} is built for`);
      }
      await db.query('BEGIN');
      try {
        // Sequential scans AND sorts priced out: with only the first, another partial index on the same rows (properties_history_published)
        // plus a Sort won in the whole suite, where the statistics differ from a lone run: that is "chose not to". With the sort priced out
        // too, the only plan that avoids it is an index that delivers (expires_at, id) in order, which is this one or none: "cannot".
        await db.query('SET LOCAL enable_seqscan = off');
        await db.query('SET LOCAL enable_sort = off');
        const plan = (await db.query(
          `EXPLAIN (COSTS OFF) SELECT x.id FROM ${table} x WHERE x.status = 'approved' AND x.deleted_at IS NULL AND x.expires_at IS NOT NULL
             AND x.expires_at <= now() AND x.expires_at > now() - interval '7 days' ORDER BY x.expires_at, x.id LIMIT 200`)).rows.map((r) => r['QUERY PLAN']).join('\n');
        assert.ok(plan.includes(index), `${table}: ${index} does not serve the sweep's choice:\n${plan}`);
        assert.ok(!/\bSort\b/.test(plan), `${table}: the choice sorts, so the index's order is not what it is asked for:\n${plan}`);
      } finally { await db.query('ROLLBACK'); }
    }
  });
});
