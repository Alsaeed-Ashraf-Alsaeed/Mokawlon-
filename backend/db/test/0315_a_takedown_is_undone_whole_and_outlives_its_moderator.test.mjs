// منصة مقاولون — 0315: a takedown is undone whole, and outlives the moderator who made it.
//
// O3's restore clears a review's actor with its takedown (it left `deleted_by`, and the restore
// answered 500); the two CHECKs refuse only an actor with no act, so the actor columns' ON DELETE SET
// NULL can succeed; and a new takedown or cancellation still names who made it (a trigger, since a
// CHECK cannot tell a new act from the foreign key erasing an actor later).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt; shared with 0271's and 0313's tests and, for
// the moderator, with the api's reviews and reports tests — every suite runs one file at a time, and
// each removes its own accounts by phone.
const PH = { customer: '+966552180084', contractor: '+966552180085', stranger: '+966552180086', moderator: '+966552180115' };
let db, app, ids = {}, modSession;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
    if (k === 'contractor' || k === 'stranger') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
  modSession = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [ids.moderator])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [ids.moderator, modSession]);
});
// Erasing accounts is the ETL's: the moderator in ANY order, which is the point (0315).
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The elevated moderator, on the owner's connection as 0120's tests do it. */
const asModerator = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [ids.moderator, modSession]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** The owner as a plain session — neither the ETL nor a moderator. */
const asOwner = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','user',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
let n = 0;
/** A hire through the door: the customer's decision, then the customer's completion — a hire is rated once it has
 *  ended (0389) — unless `live`. Its engagement, and the project. */
const hired = async ({ live = false } = {}) => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'ترميم واجهة المنزل', 'open', now(), now()) RETURNING id`, [ids.customer, `s2-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  if (!live) await finishAsHistory(db, req);   // an ended hire, as history (0491)
  const eng = (await db.query('SELECT id FROM engagements WHERE request_id = $1', [req])).rows[0].id;
  return { req, eng };
};
/** The customer's review of the contractor, through the door. */
const reviewed = async (req) => (await asApp(ids.customer, 'SELECT review_write($1, $2, 4, $3, NULL::jsonb) AS id', [ids.contractor, req, 'عمل جيد'])).rows[0].id;
/** A report as O1 files it: the id minted here, as core mints it — the filer cannot read a report
 *  back, so `RETURNING` would be refused by row security. */
const file = async (who, reported, kind, content, summary) => {
  const id = randomUUID();
  await asApp(who, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
    VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, $5)`, [id, reported, kind, content, summary]);
  return id;
};
/** The contractor reports the review, and the moderator takes it down through O3. */
const takenDownByReport = async (review) => {
  const rep = await file(ids.contractor, ids.customer, 'review', review, 'تقييم');
  await asModerator("SELECT report_resolve($1, 'resolved', 'مخالف', true)", [rep]);
  return rep;
};
const reviewRow = async (id) => (await db.query('SELECT deleted_at IS NOT NULL AS down, deleted_by FROM reviews WHERE id = $1', [id])).rows[0];

describe('0315 a takedown is undone whole', () => {
  test('A REVIEW TAKEN DOWN BY REPORT IS RESTORED: the takedown and who made it both go, and the report is dismissed', async () => {
    const { req } = await hired();
    const rid = await reviewed(req);
    const rep = await takenDownByReport(rid);
    assert.deepEqual(await reviewRow(rid), { down: true, deleted_by: ids.moderator }, 'CONTROL: the takedown named its moderator');
    await asModerator('SELECT report_restore($1, $2)', [rep, 'أعيد بعد المراجعة']);
    assert.deepEqual(await reviewRow(rid), { down: false, deleted_by: null });
    assert.equal((await db.query('SELECT status::text AS s FROM reports WHERE id = $1', [rep])).rows[0].s, 'dismissed');
  });

  test('A PHOTOGRAPH\'S restore is unchanged — it has no actor column (the control)', async () => {
    const photo = (await db.query(`INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, is_hidden)
      VALUES ($1, 1, 'مطبخ', 'https://files.mokawlon.com/public/images/s2.webp', false) RETURNING id`, [ids.contractor])).rows[0].id;
    const rep = await file(ids.customer, ids.contractor, 'ideaPhoto', photo, 'صورة');
    await asModerator("SELECT report_resolve($1, 'resolved', 'مخالف', true)", [rep]);
    assert.equal((await db.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [photo])).rows[0].is_hidden, true);
    await asModerator('SELECT report_restore($1, NULL)', [rep]);
    assert.equal((await db.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [photo])).rows[0].is_hidden, false);
  });
});

describe('0315 an act outlives the account that made it, and a new act names who', () => {
  test('ERASING THE MODERATOR keeps the takedown and the cancellation, without an actor — in one statement, whatever the order', async () => {
    // Two hires: the review needs one that has ended (0389), and a completed hire cannot also be cancelled
    // (engagements_check1), so the cancellation is of a second one, still running.
    const { req } = await hired();
    const { eng } = await hired({ live: true });
    const rid = await reviewed(req);
    await takenDownByReport(rid);
    await asOwner('UPDATE engagements SET cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 WHERE id = $1', [eng, ids.moderator, 'أُلغي']);
    // The moderator alone first: the order that could never succeed before 0315.
    await asEtl('DELETE FROM accounts WHERE id = $1', [ids.moderator]);
    assert.deepEqual(await reviewRow(rid), { down: true, deleted_by: null });
    const e = (await db.query('SELECT cancelled_at IS NOT NULL AS cancelled, cancelled_by FROM engagements WHERE id = $1', [eng])).rows[0];
    assert.deepEqual(e, { cancelled: true, cancelled_by: null });
    // Restore the moderator for the rest of the file.
    ids.moderator = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [PH.moderator, 'moderator'])).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
    modSession = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [ids.moderator])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [ids.moderator, modSession]);
  });

  test('A NEW TAKEDOWN or CANCELLATION with no actor is refused by name; with one it is not; the ETL may load a legacy act whose actor is gone', async () => {
    const { req } = await hired();
    const { eng } = await hired({ live: true });   // as above: the review's hire has ended, the cancelled one runs
    const rid = await reviewed(req);
    assert.deepEqual(await refusalOf(() => asOwner('UPDATE reviews SET deleted_at = now() WHERE id = $1', [rid])), { code: '23514', constraint: 'takedown_names_its_actor' });
    assert.deepEqual(await refusalOf(() => asOwner('UPDATE engagements SET cancelled_at = now() WHERE id = $1', [eng])), { code: '23514', constraint: 'cancellation_names_its_actor' });
    assert.deepEqual(await refusalOf(() => asOwner('UPDATE reviews SET deleted_at = now(), deleted_by = $2 WHERE id = $1', [rid, ids.moderator])), { code: null, constraint: null }, 'CONTROL: named, it goes');
    await asOwner('UPDATE reviews SET deleted_at = NULL, deleted_by = NULL WHERE id = $1', [rid]);
    assert.deepEqual(await refusalOf(() => asEtl('UPDATE reviews SET deleted_at = now() WHERE id = $1', [rid])), { code: null, constraint: null }, 'the ETL loads a legacy takedown with no actor');
    assert.deepEqual(await refusalOf(() => asEtl("UPDATE engagements SET cancelled_at = now(), cancel_reason = 'قديم' WHERE id = $1", [eng])), { code: null, constraint: null }, 'the ETL loads a legacy cancellation with no actor');
    // An act already made is not a new one: written again with no actor — a legacy act, or one whose
    // actor was erased — it is not refused. Only an act made now must say who made it.
    assert.deepEqual(await refusalOf(() => asOwner('UPDATE reviews SET deleted_at = deleted_at WHERE id = $1', [rid])), { code: null, constraint: null }, 'a takedown already made, written again');
    assert.deepEqual(await refusalOf(() => asOwner('UPDATE engagements SET cancelled_at = cancelled_at WHERE id = $1', [eng])), { code: null, constraint: null }, 'a cancellation already made, written again');
  });

  test('A REJECTED PROPERTY\'S REVIEWER ERASED: the row still says when it was reviewed, so properties_check3 holds; a reviewer with no review time is refused', async () => {
    const prop = (await asEtl(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, reviewed_at, reviewed_by, posted_at)
      VALUES ($1, $2, 'شقة مطلوبة للتجربة', 'apartment', 'wantedBuy', 'wanted', 'rejected', now(), $3, now()) RETURNING id`,
      [ids.customer, `s2-prop-${Date.now()}`, ids.moderator])).rows[0].id;
    assert.deepEqual(await refusalOf(() => asEtl('UPDATE properties SET reviewed_at = NULL WHERE id = $1', [prop])),
      { code: '23514', constraint: 'properties_reviewer_needs_a_review_time' }, 'a reviewer with no review time');
    await asEtl('DELETE FROM accounts WHERE id = $1', [ids.moderator]);
    const r = (await db.query('SELECT status::text AS s, reviewed_at IS NOT NULL AS dated, reviewed_by FROM properties WHERE id = $1', [prop])).rows[0];
    assert.deepEqual(r, { s: 'rejected', dated: true, reviewed_by: null });
    ids.moderator = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [PH.moderator, 'moderator'])).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
    modSession = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [ids.moderator])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [ids.moderator, modSession]);
  });

  test('AN ACTOR WITH NO ACT is still refused, by the new CHECKs', async () => {
    const { req, eng } = await hired();
    const rid = await reviewed(req);
    assert.deepEqual(await refusalOf(() => asEtl('UPDATE reviews SET deleted_by = $2 WHERE id = $1', [rid, ids.moderator])), { code: '23514', constraint: 'reviews_takedown_actor_needs_a_takedown' });
    assert.deepEqual(await refusalOf(() => asEtl('UPDATE engagements SET cancelled_by = $2 WHERE id = $1', [eng, ids.moderator])), { code: '23514', constraint: 'engagements_canceller_needs_a_cancellation' });
  });
});

describe('0315 the whole set: every foreign key that writes NULL into a column a CHECK reads', () => {
  // Written by hand, with why the NULL passes — a list a new such key joins, with its reason, or the
  // test is red. The columns are the ones the action writes: `confdelsetcols` where the key names
  // them, else every column of the key.
  //
  // EACH PAIR BY ITS DEFINITION AS WELL AS ITS NAME. Postgres gives a freed automatic name to the
  // next unnamed CHECK on the table, so a pair keyed by name alone stays green when its CHECK is
  // redefined under that name: dropping verification_requests_check1 and adding
  // `decided_at IS NULL OR decided_by IS NOT NULL` brought back the very contradiction 0315 removes,
  // with this test green (rev, S-2 F2). A changed definition is red here, and its reason gets read
  // again.
  //
  // CHECKS ONLY, and the claim is no wider. TRIGGERS can refuse the same erasure, and three do,
  // for anyone but the ETL: `deny_change` on plan_stage_events.actor_id and complaint_timeline.by_id
  // (append-only records), and complaints_guard on complaints.against_id (owner decision F,
  // deliberate). A test whose cleanup runs as the ETL cannot see them, so they are named here, not
  // covered (rev, S-2 pre-read).
  const DECLARED = {
    'accounts.suspended_by accounts_check3': ['CHECK (((suspended_at IS NOT NULL) OR ((suspended_until IS NULL) AND (suspended_by IS NULL) AND (suspension_reason IS NULL))))',
      'a NULL suspender passes either arm of the suspension check'],
    'complaint_timeline.by_id complaint_timeline_check': ["CHECK (((by_id IS NULL) OR (actor = 'platform'::complaint_actor)))",
      'by_id IS NULL is the first arm'],
    'complaints.resolved_by complaints_check1': ['CHECK (((resolved_by IS NULL) OR (resolved_at IS NOT NULL)))',
      'resolved_by IS NULL is the first arm'],
    'conversations.request_id conversations_request_is_advert': ["CHECK (((request_id IS NULL) OR ((NOT (advert_kind IS DISTINCT FROM 'request'::text)) AND (NOT (advert_id IS DISTINCT FROM request_id)))))",
      'request_id IS NULL is the first arm (0436: the conversation keeps advert_kind and advert_id, so it stays filed under the request it was opened about)'],
    'engagements.cancelled_by engagements_canceller_needs_a_cancellation': ['CHECK (((cancelled_by IS NULL) OR (cancelled_at IS NOT NULL)))',
      'cancelled_by IS NULL is the first arm (0315)'],
    'listing_reviews.deleted_by listing_reviews_takedown_actor_needs_a_takedown': ['CHECK (((deleted_by IS NULL) OR (deleted_at IS NOT NULL)))',
      'deleted_by IS NULL is the first arm (0413, property_reviews\' shape)'],
    'notifications.actor_id notifications_check': ['CHECK (((actor_id IS NULL) OR (actor_id <> account_id)))',
      'actor_id IS NULL is the first arm'],
    'properties.reviewed_by properties_check3': ["CHECK (((status = 'pending'::moderation_status) OR (reviewed_by IS NOT NULL) OR (reviewed_at IS NOT NULL)))",
      'passes by reviewed_at, which properties_reviewer_needs_a_review_time requires whenever reviewed_by is set (0315)'],
    'properties.reviewed_by properties_reviewer_needs_a_review_time': ['CHECK (((reviewed_by IS NULL) OR (reviewed_at IS NOT NULL)))',
      'reviewed_by IS NULL is the first arm (0315)'],
    'property_reviews.deleted_by property_reviews_takedown_actor_needs_a_takedown': ['CHECK (((deleted_by IS NULL) OR (deleted_at IS NOT NULL)))',
      'deleted_by IS NULL is the first arm (0402, the shape 0315 gave reviews)'],
    'reports.reported_id reports_check': ['CHECK (((reporter_id IS NULL) OR (reporter_id <> reported_id)))',
      'reporter_id IS NULL OR reporter_id <> reported_id: a NULL makes the comparison NULL, which a CHECK lets through'],
    'reports.reporter_id reports_check': ['CHECK (((reporter_id IS NULL) OR (reporter_id <> reported_id)))',
      'reporter_id IS NULL is the first arm'],
    'reports.resolved_by reports_check2': ['CHECK (((resolved_by IS NULL) OR (resolved_at IS NOT NULL)))',
      'resolved_by IS NULL is the first arm'],
    'reviews.deleted_by reviews_takedown_actor_needs_a_takedown': ['CHECK (((deleted_by IS NULL) OR (deleted_at IS NOT NULL)))',
      'deleted_by IS NULL is the first arm (0315)'],
    'verification_requests.decided_by verification_requests_check1': ['CHECK (((decided_by IS NULL) OR (decided_at IS NOT NULL)))',
      'decided_by IS NULL is the first arm'],
  };
  test('THE SET is the declared one, each CHECK as declared, and NOT NULL columns are never written NULL', async () => {
    const { rows } = await db.query(`
      WITH fk AS (
        SELECT c.conrelid, coalesce(c.confdelsetcols, c.conkey) AS setcols
          FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE c.contype = 'f' AND n.nspname = 'public' AND (c.confdeltype IN ('n','d') OR c.confupdtype IN ('n','d')))
      SELECT DISTINCT fk.conrelid::regclass::text AS tbl, a.attname AS col, a.attnotnull AS not_null, ck.conname AS chk,
             pg_get_constraintdef(ck.oid) AS def
        FROM fk JOIN LATERAL unnest(fk.setcols) AS k(attnum) ON true
        JOIN pg_attribute a ON a.attrelid = fk.conrelid AND a.attnum = k.attnum
        LEFT JOIN pg_constraint ck ON ck.conrelid = fk.conrelid AND ck.contype = 'c' AND k.attnum = ANY(ck.conkey)
       WHERE ck.oid IS NOT NULL OR a.attnotnull`);
    assert.deepEqual(rows.filter((r) => r.not_null).map((r) => `${r.tbl}.${r.col}`), [], 'a SET NULL key writes NULL into a NOT NULL column: the action can never succeed');
    assert.deepEqual(rows.map((r) => `${r.tbl}.${r.col} ${r.chk}`).sort(), Object.keys(DECLARED).sort());
    assert.deepEqual(Object.fromEntries(rows.map((r) => [`${r.tbl}.${r.col} ${r.chk}`, r.def])),
      Object.fromEntries(Object.entries(DECLARED).map(([k, [def]]) => [k, def])),
      'a declared CHECK has a new definition: read its reason again, and re-declare it only if the NULL still passes');
    // The control: the predicate sees the keys it is about.
    const { rows: [all] } = await db.query(`SELECT count(*)::int AS n FROM pg_constraint c JOIN pg_namespace s ON s.oid = c.connamespace
      WHERE c.contype = 'f' AND s.nspname = 'public' AND (c.confdeltype IN ('n','d') OR c.confupdtype IN ('n','d'))`);
    assert.ok(all.n >= 40, `only ${all.n} SET NULL keys seen`);
  });
});

describe('0315 what makes "a new act names who" enough: nobody but the owner writes an act or its actor', () => {
  // The triggers refuse a NEW takedown or cancellation without its actor; they do not stop an
  // actor being blanked on an act already made (rev, S-2 R3 and R4). That is safe because no role
  // but the owner can write those columns, and every door that does writes the act and its actor
  // together. The second half is the doors' own tests; the first half is pinned here, by the
  // catalogue (rev, S-2 F3): a later GRANT on any of the six would pass every behavioural test.
  const SIX = [['reviews', 'deleted_at'], ['reviews', 'deleted_by'], ['engagements', 'cancelled_at'],
    ['engagements', 'cancelled_by'], ['properties', 'reviewed_at'], ['properties', 'reviewed_by']];
  test('NO ROLE BUT THE OWNER holds INSERT or UPDATE, at table or column level, on the six act and actor columns', async () => {
    const roles = `(SELECT rolname FROM pg_roles WHERE rolname <> 'mokawlon_owner' AND NOT rolsuper AND rolname !~ '^pg_'
                    UNION ALL SELECT 'public')`;
    const { rows } = await db.query(`
      SELECT r.rolname || ' ' || p.priv || ' ' || t.tbl || '.' || t.col AS held
        FROM ${roles} r(rolname)
        CROSS JOIN unnest($1::text[], $2::text[]) AS t(tbl, col)
        CROSS JOIN (VALUES ('INSERT'), ('UPDATE')) p(priv)
       WHERE has_column_privilege(r.rolname, t.tbl, t.col, p.priv)`, [SIX.map(([t]) => t), SIX.map(([, c]) => c)]);
    assert.deepEqual(rows.map((r) => r.held), []);
    // The control: the same roles, the same predicate, every column of the three tables. The app
    // inserts and edits a property's other columns (an owner's advert), so it finds something, and
    // the zero above is not a predicate that can find nothing.
    const { rows: [ctl] } = await db.query(`
      SELECT count(*)::int AS n
        FROM ${roles} r(rolname)
        JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name IN ('reviews', 'engagements', 'properties')
        CROSS JOIN (VALUES ('INSERT'), ('UPDATE')) p(priv)
       WHERE has_column_privilege(r.rolname, c.table_name, c.column_name, p.priv)`);
    assert.ok(ctl.n > 0, 'the predicate finds no write by any role on any column of the three tables');
  });
});
