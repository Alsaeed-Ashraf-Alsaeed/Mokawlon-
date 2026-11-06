// منصة مقاولون — 0296: an upload nothing holds is let go (mokawlon-c8, finding 59d-1). The count
// every referencing table keeps, the two roads to "held by nothing" — never attached, and attached
// then dropped by a cascade — the day's grace, the race taken back, the index the sweep walks, and
// the rule that makes the store sweep's guard load-bearing: every foreign key to uploads carries
// the trigger.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = '+966552180157';
let db, app, worker, me;
let slugs = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
  me = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'حامل الصور', true) RETURNING id", [PH])).rows[0].id;
});
async function cleanup() {
  await db.query("DELETE FROM rate_limits WHERE scope IN ('uploads', 'uploads_complete') AND key IN (SELECT id::text FROM accounts WHERE phone = $1)", [PH]);
  await db.query('DELETE FROM listings WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1)', [PH]);
  await db.query('DELETE FROM accounts WHERE phone = $1', [PH]);
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

const asApp = async (sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
/** Signed and completed through the real doors — the state U2 leaves. */
async function finished(kind = 'public_image') {
  const s = (await asApp('SELECT outcome, id FROM upload_sign($1::upload_kind, $2, $3, NULL, NULL)', [kind, 'image/webp', 64])).rows[0];
  assert.equal(s.outcome, 'signed', kind);
  const url = kind === 'public_image' ? `https://files.mokawlon.com/public/images/${s.id}.webp` : null;
  const c = (await asApp('SELECT outcome FROM upload_complete($1, 64, $2, $3, NULL, NULL)', [s.id, 'image/webp', url])).rows[0];
  assert.equal(c.outcome, 'done', kind);
  return s.id;
}
async function signedOnly() {
  return (await asApp("SELECT id FROM upload_sign('public_image', 'image/webp', 64, NULL, NULL)")).rows[0].id;
}
/** A pending listing with one photo, held by `upload` — the photo floor is checked at commit. */
async function listingWith(upload) {
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status)
       VALUES ($1, $2, 'بلك اسمنتي للبيع', 'cement', 'sale', 'sale', 'pending') RETURNING id`,
      [me, `hold-${process.pid}-${++slugs}`])).rows[0].id;
    await db.query("INSERT INTO listing_images (listing_id, ordinal, url, upload_id) VALUES ($1, 1, 'https://x/1.webp', $2)", [id, upload]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const heldBy = async (id) => Number((await db.query('SELECT held_by FROM uploads WHERE id = $1', [id])).rows[0].held_by);
const letGoneAt = async (id) => (await db.query('SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0].detached_at;
const aged = (ids, by) => db.query('UPDATE uploads SET completed_at = now() - $2::interval WHERE id = ANY($1)', [ids, by]);
const letGo = async () => Number((await asWorker('SELECT uploads_let_go(200) AS n')).rows[0].n);

describe('0296 an upload nothing holds', () => {
  test('the count follows every reference: attached, moved to another upload, unattached, dropped by a cascade — never below zero', async () => {
    const u = await finished(), v = await finished();
    assert.deepEqual([await heldBy(u), await heldBy(v)], [0, 0], 'a finished upload starts held by nothing');
    // The account's picture — the one referencing column not called upload_id.
    await db.query('UPDATE accounts SET photo_upload_id = $1 WHERE id = $2', [u, me]);
    assert.equal(await heldBy(u), 1);
    await db.query('UPDATE accounts SET photo_upload_id = NULL WHERE id = $1', [me]);
    assert.equal(await heldBy(u), 0);
    // A listing's photo, then the same row pointed at another upload.
    const l = await listingWith(u);
    assert.equal(await heldBy(u), 1);
    await db.query('UPDATE listing_images SET upload_id = $1 WHERE listing_id = $2', [v, l]);
    assert.deepEqual([await heldBy(u), await heldBy(v)], [0, 1]);
    // A CASCADE: the listing goes, its photo rows with it, and nothing but the trigger sees it.
    await db.query('DELETE FROM listings WHERE id = $1', [l]);
    assert.equal(await heldBy(v), 0, 'a cascade dropped the photo and the count never heard');
    // A count that drifted to zero while held is floored, not driven negative — and the user's
    // own write is not aborted over it.
    const l2 = await listingWith(v);
    await db.query('UPDATE uploads SET held_by = 0 WHERE id = $1', [v]);
    await db.query('DELETE FROM listings WHERE id = $1', [l2]);
    assert.equal(await heldBy(v), 0);
  });

  test('both roads end in one place: a day after completion, held by nothing, it is LET GO — and nothing held, within the day, or unfinished is touched', async () => {
    const neverFinished = await signedOnly();
    const neverAttached = await finished();
    const chatPicture = await finished('chat_image');   // no door attaches one yet
    // ORPHAN-UPLOADS (rev11's V-a on VERIFY-API): a private identity document whose request never landed, or was
    // refused, is held by nothing; it is let go and removed by the same two steps, not kept for ever.
    const privateDocument = await finished('verification_doc');
    const attached = await finished(); await listingWith(attached);
    const withinTheDay = await finished();
    const cascaded = await finished(); await db.query('DELETE FROM listings WHERE id = $1', [await listingWith(cascaded)]);
    await aged([neverAttached, chatPicture, privateDocument, attached, cascaded], '2 days');
    await aged([withinTheDay], '23 hours');
    await db.query("UPDATE uploads SET created_at = now() - interval '2 days' WHERE id = $1", [neverFinished]);

    assert.ok(await letGo() >= 4, 'the four that nothing held were not let go');
    for (const [name, id] of Object.entries({ neverAttached, chatPicture, privateDocument, cascaded })) {
      assert.notEqual(await letGoneAt(id), null, `${name} was not let go`);
    }
    for (const [name, id] of Object.entries({ attached, withinTheDay, neverFinished })) {
      assert.equal(await letGoneAt(id), null, `${name} was let go`);
    }
    // Letting go is only a mark; a second round finds nothing more of ours.
    assert.equal(await letGo(), 0);

    // THEN THE MACHINERY THAT WAS ALREADY THERE: an hour on, the store sweep lists them — behind
    // its own guard — and the row is forgotten once the object is gone.
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = ANY($1)", [[neverAttached, chatPicture, privateDocument, cascaded]]);
    const listed = new Set((await asWorker('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id));
    assert.deepEqual([neverAttached, chatPicture, privateDocument, cascaded].map((id) => listed.has(id)), [true, true, true, true]);
    assert.equal(listed.has(attached), false);
    for (const id of [neverAttached, chatPicture, privateDocument, cascaded]) {
      assert.equal(Number((await asWorker('SELECT upload_forget($1) AS n', [id])).rows[0].n), 1);
    }
  });

  test('a late attach takes the letting go back: held again, it ends attached, not let go', async () => {
    const late = await finished();
    await aged([late], '2 days');
    await letGo();
    assert.notEqual(await letGoneAt(late), null);
    // The doors refuse a let-go upload, so only a race does this: the attach checked before the
    // sweep committed, and its insert lands after.
    await listingWith(late);
    assert.equal(await heldBy(late), 1);
    assert.equal(await letGoneAt(late), null, 'an attached photo is still marked let go, and would be refused by the next door that edits it');
  });

  test('the sweep walks an index of the unheld, not every upload ever made', async () => {
    // NON-DEGENERATE: two thousand finished uploads that something holds, and four that nothing
    // does — the population the sweep must not re-read every five minutes.
    await db.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, created_at, completed_at, held_by)
       SELECT $1, 'chat_image', 'chat/t/' || $2 || '/' || g, 'image/webp', 10,
              now() - (g || ' minutes')::interval - interval '3 days', now() - (g || ' minutes')::interval - interval '3 days', 1
         FROM generate_series(1, 2000) g`, [me, process.pid]);
    const orphans = [await finished(), await finished(), await finished(), await finished()];
    await aged(orphans, '2 days');
    await db.query('ANALYZE uploads');
    const plan = (await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT d.id FROM uploads d
        WHERE d.held_by = 0 AND d.completed_at IS NOT NULL AND d.detached_at IS NULL
          AND d.completed_at < now() - interval '1 day'
        ORDER BY d.completed_at, d.id LIMIT 200`)).rows[0]['QUERY PLAN'][0].Plan;
    const nodes = []; (function walk(n) { nodes.push(n); (n.Plans ?? []).forEach(walk); })(plan);
    const scan = nodes.find((n) => n['Relation Name'] === 'uploads');
    assert.equal(scan['Index Name'], 'uploads_unheld', `the sweep read uploads by ${scan['Node Type']}`);
    assert.ok(scan['Actual Rows'] <= 200 && scan['Actual Rows'] >= orphans.length,
      `rows examined: ${scan['Actual Rows']} — the held ones should never be read`);
    await db.query("DELETE FROM uploads WHERE object_key LIKE 'chat/t/' || $1 || '/%'", [process.pid]);
    await letGo();
  });

  test('EVERY foreign key to uploads carries the trigger, for its own column — a key without it is a photo deleted while in use', async () => {
    const { rows } = await db.query(
      `SELECT c.relname, a.attname,
              EXISTS (SELECT 1 FROM pg_trigger t
                       WHERE t.tgrelid = k.conrelid AND NOT t.tgisinternal AND t.tgenabled <> 'D'
                         AND t.tgfoid = 'uploads_hold'::regproc
                         AND encode(t.tgargs, 'escape') = a.attname || '\\000'
                         AND t.tgtype & 4 <> 0 AND t.tgtype & 8 <> 0 AND t.tgtype & 16 <> 0   -- INSERT, DELETE, UPDATE
                         AND t.tgattr::int2[] @> ARRAY[a.attnum]) AS held
         FROM pg_constraint k
         JOIN pg_class c ON c.oid = k.conrelid
         JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
        WHERE k.contype = 'f' AND k.confrelid = 'uploads'::regclass
        ORDER BY c.relname`);
    // CONTROL: the population is the eight named in the migration, messages since 0364 and a project's other
    // pictures since 0365, a reported project's held ones since 0370, not an empty set passing.
    assert.equal(rows.length, 11, `columns referencing uploads: ${rows.map((r) => r.relname).join(', ')}`);
    assert.deepEqual(rows.filter((r) => !r.held).map((r) => `${r.relname}.${r.attname}`), [],
      'these reference uploads without keeping its count: their uploads are let go after a day and '
      + 'deleted an hour later while in use — add the uploads_hold trigger for the column');
  });

  test('the worker lets go; nobody else does, and nobody calls the trigger function', async () => {
    const g = (await db.query(`SELECT
      has_function_privilege('mokawlon_worker', 'uploads_let_go(integer)', 'EXECUTE') AS worker_let_go,
      has_function_privilege('mokawlon_app', 'uploads_let_go(integer)', 'EXECUTE') AS app_let_go,
      has_function_privilege('mokawlon_ro', 'uploads_let_go(integer)', 'EXECUTE') AS ro_let_go,
      has_function_privilege('mokawlon_app', 'uploads_hold()', 'EXECUTE') AS app_hold,
      has_function_privilege('mokawlon_worker', 'uploads_hold()', 'EXECUTE') AS worker_hold`)).rows[0];
    assert.deepEqual(g, { worker_let_go: true, app_let_go: false, ro_let_go: false, app_hold: false, worker_hold: false });
    // BUILT, not read off the grant: the app's own connection, signed in, is refused. (Behind the
    // grant the function asks `app_is_system()`, which is the LOGIN role — owner or worker — so no
    // setting a caller can make stands in for it.)
    await assert.rejects(asApp('SELECT uploads_let_go(1)'), (e) => e.code === '42501');
  });
});
