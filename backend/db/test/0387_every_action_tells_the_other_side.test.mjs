// منصة مقاولون — 0387: every action tells the other side (the owner, 8 Nov: "Notifications must arrive for every
// action"). A milestone started tells the customer; one sent back tells the contractor what is missing; the last payment
// tells both the project is finished and asks them to rate; a report leaving the queue tells its reporter. Through the
// doors as the clients call them, as the app login (a moderator's as the owner login with an elevated session, as 0377).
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
// By the time each was written: a door's transaction starts after the mark, so its notices sort after it.
const since = async (who, mark) => (await db.query(
  'SELECT title FROM notifications WHERE account_id = $1 AND created_at > $2 ORDER BY created_at, id', [who, mark])).rows.map((r) => r.title);
const mark = async () => (await db.query('SELECT clock_timestamp() AS m')).rows[0].m;

let n = 0;
const hired = async (price = 300000) => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `n4-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', $3) RETURNING id`,
    [req, ids.contractor, price])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
};
const save = (req, stages) => asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify(stages)]);
const accept = (req) => asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
const stage = async (req, key) => (await db.query('SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = $2', [req, key])).rows[0].id;
const move = (who, id, next, note = null) => asApp(who, 'SELECT plan_stage_move($1, $2::stage_status, $3)', [id, next, note]);
const walk = async (id) => { await move(ids.contractor, id, 'inProgress'); await move(ids.contractor, id, 'submitted');
  await move(ids.customer, id, 'approved'); await move(ids.customer, id, 'paid'); };
const ORIGINAL = [{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'الهيكل الخرساني والأسقف للدور الأرضي والأول', amount: 200000 }];
/** A hired project with a two-milestone schedule the contractor accepted. */
const agreed = async () => {
  const req = await hired();
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await save(req, ORIGINAL);
  await accept(req);
  return req;
};
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);

describe('0387 a milestone started, or sent back, tells the other side', () => {
  test('N1: the contractor starts a milestone; the customer is told, by the contractor, opening the project', async () => {
    const req = await agreed();
    const s1 = await stage(req, 's1');
    const before = await mark();
    await move(ids.contractor, s1, 'inProgress');
    assert.deepEqual(await titled(ids.customer, 'بدأ تنفيذ مرحلة'), [{ type: 'serviceRequested', title: 'بدأ تنفيذ مرحلة',
      body: 'بدأ المقاول تنفيذ مرحلة "الأساسات"', target_type: 'request', target_id: req, opens: null, actor_id: ids.contractor, by_system: false }]);
    // The contractor, who did it, is told nothing.
    assert.deepEqual(await since(ids.contractor, before), []);
    // A long title is cut as every other milestone notice cuts it.
    await walk(s1);
    await move(ids.contractor, await stage(req, 's2'), 'inProgress');
    assert.ok(ORIGINAL[1].title.length > 40, 'CONTROL: the title is long enough to be cut');
    // At its last whole word within forty, with «…» (0454's notice_cut): the 40th code point is inside «والأول».
    assert.ok(ORIGINAL[1].title.startsWith('الهيكل الخرساني والأسقف للدور الأرضي والأول'), 'CONTROL: the title is the one cut below');
    assert.equal((await titled(ids.customer, 'بدأ تنفيذ مرحلة')).at(-1).body, 'بدأ المقاول تنفيذ مرحلة "الهيكل الخرساني والأسقف للدور الأرضي…"');
  });

  test('N2: the customer sends a submitted milestone back; the contractor is told, with what is missing on one line', async () => {
    const req = await agreed();
    const s1 = await stage(req, 's1');
    await move(ids.contractor, s1, 'inProgress');
    await move(ids.contractor, s1, 'submitted', 'صببنا القواعد');
    const before = await mark();
    await move(ids.customer, s1, 'inProgress', '  لم تُعزل القواعد\n\nضد الرطوبة\t بعد  ');
    assert.deepEqual(await titled(ids.contractor, 'المرحلة لم تكتمل بعد'), [{ type: 'serviceRequested', title: 'المرحلة لم تكتمل بعد',
      body: 'أعاد العميل مرحلة "الأساسات" لاستكمالها. ما ينقص: لم تُعزل القواعد ضد الرطوبة بعد', target_type: 'request', target_id: req,
      opens: null, actor_id: ids.customer, by_system: false }]);
    assert.deepEqual(await since(ids.customer, before), []);
    // The stored note is trimmed of what either client trims (0339's app_trim), the no-break space with it.
    assert.equal((await db.query('SELECT note FROM plan_stages WHERE id = $1', [s1])).rows[0].note, 'لم تُعزل القواعد ضد الرطوبة بعد');
  });

  test('N2 without a note, or with only space: no «ما ينقص», and never the contractor\'s own «ماذا أنجزت؟» as the answer', async () => {
    for (const note of [null, '', '  \n\t ']) {
      const req = await agreed();
      const s1 = await stage(req, 's1');
      await move(ids.contractor, s1, 'inProgress');
      await move(ids.contractor, s1, 'submitted', 'صببنا القواعد');
      await move(ids.customer, s1, 'inProgress', note);
      assert.deepEqual((await titled(ids.contractor, 'المرحلة لم تكتمل بعد')).filter((r) => r.target_id === req).map((r) => r.body),
        ['أعاد العميل مرحلة "الأساسات" لاستكمالها'], JSON.stringify(note));
    }
  });

  test('the moves that told already tell as before, and once: submit, approve, pay', async () => {
    const req = await agreed();
    const s1 = await stage(req, 's1');
    const before = await mark();
    await move(ids.contractor, s1, 'inProgress');
    await move(ids.contractor, s1, 'submitted');
    await move(ids.customer, s1, 'approved');
    await move(ids.customer, s1, 'paid');
    assert.deepEqual(await since(ids.customer, before), ['بدأ تنفيذ مرحلة', 'مرحلة بانتظار الاعتماد']);
    assert.deepEqual(await since(ids.contractor, before), ['تم اعتماد المرحلة', 'تم تأكيد السداد']);
  });
});

describe('0387 the last payment finishes the project and tells both', () => {
  test('N3: both are told, once, and asked to rate; the contractor\'s says the job was recorded, which it was', async () => {
    const req = await agreed();
    await walk(await stage(req, 's1'));
    assert.deepEqual(await titled(ids.contractor, 'تم إنجاز المشروع'), [], 'one milestone paid of two finishes nothing');
    await walk(await stage(req, 's2'));
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'completed');
    assert.deepEqual(await titled(ids.contractor, 'تم إنجاز المشروع'), [{ type: 'requestUpdate', title: 'تم إنجاز المشروع',
      body: 'سُددت كل دفعات المشروع فاكتمل، وأضيف إلى أعمالك المنجزة. قيّم تعاملك مع العميل.', target_type: 'request', target_id: req,
      opens: null, actor_id: ids.customer, by_system: false }]);
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM contractor_jobs_done j JOIN engagements e ON e.id = j.engagement_id
      WHERE e.request_id = $1`, [req])).rows[0].n, 1, 'CONTROL: the job the notice speaks of is on record');
    assert.deepEqual(await titled(ids.customer, 'اكتمل المشروع'), [{ type: 'requestUpdate', title: 'اكتمل المشروع',
      body: 'سُددت كل دفعات المشروع فاكتمل. قيّم تعاملك مع المقاول.', target_type: 'request', target_id: req,
      opens: null, actor_id: null, by_system: true }]);
    // G6: an addition after the handover, walked to paid, finishes nothing again and tells nobody again.
    await save(req, [...ORIGINAL, { id: 'x1', title: 'مظلة السيارة', amount: 15000 }]);
    await accept(req);
    await walk(await stage(req, 'x1'));
    assert.equal((await titled(ids.contractor, 'تم إنجاز المشروع')).filter((r) => r.target_id === req).length, 1);
    assert.equal((await titled(ids.customer, 'اكتمل المشروع')).filter((r) => r.target_id === req).length, 1);
  });

  test('N3 by the contractor\'s own acceptance: their notice is the system\'s, never one naming them as its actor', async () => {
    // Paid 100,000 of an accepted 300,000; the customer drops the unpaid milestone, which clears the acceptance and
    // leaves the schedule below the floor, so it finishes only when the contractor accepts what is left (plan_recount).
    const req = await agreed();
    await walk(await stage(req, 's1'));
    await save(req, [ORIGINAL[0]]);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'inProgress');
    await accept(req);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'completed');
    assert.deepEqual((await titled(ids.contractor, 'تم إنجاز المشروع')).filter((r) => r.target_id === req).map((r) => [r.actor_id, r.by_system]),
      [[null, true]]);
    assert.deepEqual((await titled(ids.customer, 'اكتمل المشروع')).filter((r) => r.target_id === req).map((r) => [r.actor_id, r.by_system]),
      [[null, true]]);
  });

  test('N3: the loader finishing a schedule it carries over tells nobody (its notices were Firebase\'s, already sent)', async () => {
    const req = await hired();
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    await save(req, [ORIGINAL[0]]);
    const s1 = await stage(req, 's1');
    const before = await mark();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
      for (const next of ['inProgress', 'submitted', 'approved', 'paid']) await db.query('SELECT plan_stage_move($1, $2::stage_status)', [s1, next]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'completed', 'CONTROL: the load finished it');
    assert.deepEqual([...await since(ids.customer, before), ...await since(ids.contractor, before)], []);
  });

  test('N3 says «وأضيف إلى أعمالك المنجزة» only where the job is on record', async () => {
    const req = await agreed();
    await walk(await stage(req, 's1'));
    // The engagement's contractor without a profile is credited nothing (plan_recount's EXISTS): the clause goes.
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM contractor_profiles WHERE account_id = $1', [ids.contractor]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
    try {
      await walk(await stage(req, 's2'));
      assert.deepEqual((await titled(ids.contractor, 'تم إنجاز المشروع')).filter((r) => r.target_id === req).map((r) => r.body),
        ['سُددت كل دفعات المشروع فاكتمل. قيّم تعاملك مع العميل.']);
    } finally {
      await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [ids.contractor]);
    }
  });
});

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
         VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200078', '2027-01-01', point(46.7, 24.7)) RETURNING id`,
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
  test('the reporter\'s notice is a definer nobody calls but report_resolve; the three doors keep their grants', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, p.proconfig AS cfg,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.proname IN ('plan_stage_move', 'plan_recount', 'report_resolve', 'report_tells_reporter') ORDER BY 1`);
    const d = (sig, app) => ({ sig, definer: true, cfg: ['search_path=public'], app, worker: false, ro: false, anyone: false });
    assert.deepEqual(rows, [d('plan_recount(uuid)', false), d('plan_stage_move(uuid,stage_status,text,text[])', true),
      d('report_resolve(uuid,report_status,text,boolean)', true), d('report_tells_reporter(uuid)', false)]);
  });
});
