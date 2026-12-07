// منصة مقاولون — 0387: every action tells the other side (the owner, 8 Nov: "Notifications must arrive for every
// action"). A report leaving the queue tells its reporter. Through the doors as the clients call them, as the app login (a
// moderator's as the owner login with an elevated session, as 0377).
//
// 0387 told the payment plan's sides too: a milestone started or sent back, and the last payment finishing the project. Those
// tests went with the plan's doors (0544, pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it , but keep the
// notifcations as they are»: the notices already sent stay in every inbox, and nothing writes a new one). What 0407 hands to
// this file, the reporter's notice, stays here (REVIEW-D B2b).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183738', contractor: '+966552183739', reporter: '+966552183740', moderator: '+966552183741',
  someone: '+966552183742' };
let db, app, ids = {}, modSession;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)"); await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED');
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
    if (k === 'contractor') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [ids.moderator])).rows[0];
  modSession = s.id;
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [ids.moderator, s.id, s.family_id]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asModerator = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [ids.moderator, modSession]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** Every notice an account holds about a target (or about nothing), oldest first, as the reader's list draws it. */
const notices = async (who, target = null) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND ($2::uuid IS NULL OR target_id = $2) ORDER BY created_at, id`, [who, target])).rows;
const titled = async (who, title) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND title = $2 ORDER BY created_at, id`, [who, title])).rows;

let n = 0;
const hired = async (price = 300000) => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `n4-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', $3) RETURNING id`,
    [req, ids.contractor, price])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
};
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);

describe('0387 a report leaving the queue tells its reporter', () => {
  const file = async (reported, kind, content) => {
    const id = randomUUID();
    await asApp(ids.reporter, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
      VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, 'مشي')`, [id, reported, kind, content]);
    return id;
  };
  const resolve = (id, status, takedown = false) => asModerator('SELECT report_resolve($1, $2::report_status, $3, $4)', [id, status, 'تمت المراجعة', takedown]);
  const toldReporter = () => titled(ids.reporter, 'راجعنا بلاغك');
  const property = async () => {
    await db.query('BEGIN');
    try {
      const { rows: [r] } = await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry, location)
         VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200078', '2030-12-31', point(46.7, 24.7)) RETURNING id`,
        [ids.customer, `n4-p-${process.pid}-${++n}`]);
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [r.id]);
      await db.query('COMMIT'); return r.id;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const SAID = (what) => `راجع فريق مقاولون بلاغك عن ${what}. شكرًا لك.`;
  const row = (what, target_type, target_id, opens = null) => ({ type: 'moderation', title: 'راجعنا بلاغك', body: SAID(what),
    target_type, target_id, opens, actor_id: null, by_system: true });

  test('N4: closed, the reporter is told it was looked at, never what was done; the advert\'s page is the tap', async () => {
    await forget();
    const ad = await property();
    const rep = await file(ids.customer, 'property', ad);
    assert.deepEqual(await toldReporter(), [], 'filing tells the reporter nothing');
    await resolve(rep, 'resolved', true);
    assert.deepEqual(await toldReporter(), [row('إعلان عقاري', 'property', ad)]);
    // CONTROL: the owner's takedown notice (0377) still goes, to the owner only.
    assert.equal((await titled(ids.customer, 'تم إخفاء محتوى لك بعد مراجعة بلاغ')).length, 1);
    // Put back in the queue and closed again, or the takedown undone: nothing more to the reporter.
    await resolve(rep, 'pending');
    assert.equal((await db.query('SELECT status::text AS s FROM reports WHERE id = $1', [rep])).rows[0].s, 'pending', 'CONTROL: re-opened');
    await resolve(rep, 'dismissed');
    await asModerator('SELECT report_restore($1, $2)', [rep, 'أعيد']);
    assert.equal((await toldReporter()).length, 1);
  });

  test('N4: a dismissal tells as a resolution does, and «pending» to «pending» tells nobody', async () => {
    await forget();
    const ad = await property();
    const rep = await file(ids.customer, 'property', ad);
    await resolve(rep, 'pending');
    assert.deepEqual(await toldReporter(), []);
    await resolve(rep, 'dismissed');
    assert.deepEqual(await toldReporter(), [row('إعلان عقاري', 'property', ad)]);
  });

  test('a takedown NULL is the omitted one, no takedown: the advert stays up and the reporter is told as for false', async () => {
    await forget();
    const ad = await property();
    const rep = await file(ids.customer, 'property', ad);
    await asModerator('SELECT report_resolve($1, $2::report_status, NULL, NULL)', [rep, 'resolved']);
    assert.deepEqual((await db.query('SELECT deleted_at IS NULL AS up FROM properties WHERE id = $1', [ad])).rows, [{ up: true }]);
    assert.deepEqual((await db.query('SELECT took_down FROM reports WHERE id = $1', [rep])).rows, [{ took_down: false }]);
    assert.deepEqual(await toldReporter(), [row('إعلان عقاري', 'property', ad)]);
    assert.deepEqual(await titled(ids.customer, 'تم إخفاء محتوى لك بعد مراجعة بلاغ'), []);
    // CONTROL: the default is NULL, as 0387 declares it.
    assert.equal((await db.query(`SELECT pg_get_function_arguments('report_resolve(uuid,report_status,text,boolean)'::regprocedure) AS a`)).rows[0].a,
      'p_report uuid, p_status report_status, p_note text DEFAULT NULL::text, p_takedown boolean DEFAULT NULL::boolean');
  });

  test('N4 targets by kind: an offer opens its project; a contractor\'s profile its page; anyone else\'s, the account page', async () => {
    await forget();
    const req = await hired(1000);
    const offer = (await db.query('SELECT id FROM applications WHERE request_id = $1', [req])).rows[0].id;
    await resolve(await file(ids.contractor, 'offer', offer), 'dismissed');
    await resolve(await file(ids.contractor, 'profile', null), 'dismissed');
    await resolve(await file(ids.someone, 'profile', null), 'dismissed');
    assert.deepEqual(await toldReporter(), [row('عرض سعر', 'request', req), row('حساب', 'worker', ids.contractor),
      row('حساب', null, null, 'account')]);
  });

  test('N4 a review of a contractor opens their page; a deleted reporter is told nothing', async () => {
    await forget();
    const req = await hired(1000);
    await finishAsHistory(db, req);   // a hire is rated once it has ended (0389); ended as history (0491)
    const rv = (await asApp(ids.customer, 'SELECT review_write($1, $2, 4, $3, NULL::jsonb) AS id', [ids.contractor, req, 'عمل جيد'])).rows[0].id;
    await resolve(await file(ids.customer, 'review', rv), 'dismissed');
    assert.deepEqual(await toldReporter(), [row('تقييم', 'worker', ids.contractor)]);
    const rep = await file(ids.customer, 'profile', null);
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.reporter]);
    try {
      await resolve(rep, 'dismissed');
      assert.equal((await toldReporter()).length, 1);
    } finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.reporter]); }
  });
});

describe('0387 the reporter\'s notice and the loader', () => {
  test('called under the loader\'s role, the helper tells nobody, though the report is closed and its reporter live', async () => {
    await forget();
    const rep = randomUUID();
    await asApp(ids.reporter, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
      VALUES ($1, app_account_id(), $2, 'profile', 'offensive', NULL, 'مشي')`, [rep, ids.contractor]);
    await db.query("UPDATE reports SET status = 'dismissed', resolved_at = now() WHERE id = $1", [rep]);
    const call = async (role) => {
      await db.query('BEGIN');
      try { await db.query("SELECT set_config('app.role',$1,true)", [role]); await db.query('SELECT report_tells_reporter($1)', [rep]); await db.query('COMMIT'); }
      catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    await call('etl');
    assert.deepEqual(await titled(ids.reporter, 'راجعنا بلاغك'), []);
    // CONTROL: the same call under any other role tells them.
    await call('moderator');
    assert.equal((await titled(ids.reporter, 'راجعنا بلاغك')).length, 1);
  });
});

describe('0387 catalogue', () => {
  test('the reporter\'s notice is a definer nobody calls but report_resolve; the doors keep their grants', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, p.proconfig AS cfg,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.proname IN ('plan_stage_move', 'plan_recount', 'report_resolve', 'report_tells_reporter') ORDER BY 1`);
    const d = (sig, app) => ({ sig, definer: true, cfg: ['search_path=public'], app, worker: false, ro: false, anyone: false });
    // The plan's two (`plan_recount`, `plan_stage_move`) are read for too, and are gone (0544).
    assert.deepEqual(rows, [d('report_resolve(uuid,report_status,text,boolean)', true), d('report_tells_reporter(uuid)', false)]);
  });
});
