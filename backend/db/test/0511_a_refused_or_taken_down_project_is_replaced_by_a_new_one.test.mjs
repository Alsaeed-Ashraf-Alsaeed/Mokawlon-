// منصة مقاولون — 0511: nobody edits a project; one a moderator refused or took down is REPLACED by a new project, sent to the
// moderators as new, and the old one is deleted, in one transaction (the owner, 23 Nov 2026: «a user can't edit a project unless a
// moderator took it down … you will creae a fresh new project and delete the only one»).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every write under test is made as the APP ROLE with a session, through request_replace and the moderators' doors, the way
// production makes it; the setup alone (accounts, a row born pending, an upload, a loaded quote) is the owner's. A notice is proven
// in the receiver's inbox after a NON-ETL write (AGENTS.md: an ETL write tells nobody by design, so a «tells nobody» test there
// stays green for the wrong reason); the one ETL control below shows that.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  customer: '+966552198501', other: '+966552198502', modA: '+966552198503', modB: '+966552198504', revoked: '+966552198505',
  contractor1: '+966552198506', contractor2: '+966552198507', reporter: '+966552198508',
  // Two customers who LEAVE (account_delete) in the deadlock tests: a deleted account is no fixture for any other test.
  leaverA: '+966552198509', leaverB: '+966552198510',
};
// The words are written here, never read from the function under test.
const BACK = 'مشروع أُعيد إرساله للمراجعة';
const DIGEST = 'مشاريع جديدة بانتظار المراجعة';
const DELETED = 'تم حذف الطلب';

let db, app, id, session = {}, cityId, regionId, trades;
let seq = 0;

async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  id = {};
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [phone])).rows[0].id;
    session[who] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id[who]])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [id.modA, id.modB]);
  await db.query('INSERT INTO moderators (account_id, revoked_at) VALUES ($1, now())', [id.revoked]);
  for (const m of ['modA', 'modB']) {
    await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id[m], session[m]]);
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [id.contractor1, id.contractor2]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
  trades = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 3')).rows.map((r) => r.id);
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** `sql` on the app role as `who`, with their session: the connection and the settings the API's withActor gives a request. */
async function asApp(who, sql, params = []) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [id[who], session[who]]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
const refusal = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
/** The setup's own writes on the owner connection, as `who` (a row born pending is what every create door leaves). */
async function asOwner(who, fn, etl = false) {
  await db.query('BEGIN');
  try {
    if (who) await db.query("SELECT set_config('app.account_id', $1, true)", [id[who]]);
    if (etl) await db.query("SELECT set_config('app.role', 'etl', true)");
    const out = await fn();
    await db.query('COMMIT');
    return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

const DETAILS = 'ترميم واجهة فيلا مع دهان خارجي للأسوار وتركيب مظلة للمدخل في حي النرجس';
/** Descriptions UNLIKE one another: the duplicate check reads a whole day of one customer's projects, so two fixtures that read alike
 *  within a test would refuse each other. The first is DETAILS, the one the moderators' notice below is worked out from. */
const POOL = [DETAILS,
  'تمديد شبكة سباكة جديدة لحمامين ومطبخ مع تركيب سخانات مركزية في الدور الأول',
  'تركيب نظام تكييف مركزي لمبنى تجاري من ثلاثة طوابق مع صيانة دورية سنوية',
  'أعمال كهرباء كاملة لمعرض سيارات تشمل لوحات التوزيع والإنارة الخارجية',
  'بناء سور خرساني حول أرض سكنية بمساحة ستمائة متر مع بوابة حديدية كبيرة',
  'تركيب أرضيات رخام وبورسلين لصالة وغرفة معيشة وممرات في شقة جديدة',
  'عزل مائي وحراري لسطح عمارة سكنية قديمة وإصلاح التشققات الظاهرة',
  'تصميم وتنفيذ حديقة منزلية مع نظام ري آلي وإضاءة جمالية ومقاعد خارجية',
  'تركيب مصعد كهربائي لمبنى من أربعة أدوار مع أعمال الحفر والكهرباء اللازمة',
  'دهان داخلي كامل لفيلا من دورين مع معالجة الرطوبة في الجدران السفلية',
  'صيانة شبكة صرف صحي متهالكة في مجمع سكني صغير وتغيير المواسير التالفة',
  'تنفيذ أسقف جبس بورد بتصاميم حديثة وإضاءة مخفية في ثلاث غرف نوم'];
let pooled = 0;
const nextDetails = () => POOL[pooled++ % POOL.length];
/** A project born pending, as the create door leaves it. */
const born = (who = 'customer', details = DETAILS, tradeIds = [trades[0]]) => asOwner(who, async () => {
  const r = (await db.query(
    'INSERT INTO requests (customer_id, slug, details, city_id, region_id) VALUES (app_account_id(), $1, $2, $3, $4) RETURNING id',
    [`r511-${process.pid}-${++seq}`, details, cityId, regionId])).rows[0].id;
  for (const [i, t] of tradeIds.entries()) await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, $3)', [r, t, i + 1]);
  return r;
});
/** A moderator's decision through the door, as core's admin route calls it. */
const decide = (row, status, note = null, who = 'modA') => asApp(who, 'SELECT request_review($1, $2::request_status, $3)', [row, status, status === 'rejected' ? note : null]);
/** A project a moderator refused (first review, or after publication: `published` first takes it live). */
const refused = async (opts = {}) => {
  const row = await born('customer', opts.details ?? nextDetails(), opts.trades ?? [trades[0]]);
  const note = opts.note === undefined ? 'اذكر المدينة والمساحة' : opts.note;
  if (opts.published) {
    await decide(row, 'open');
    // 0534 (MOD-CANCEL): refusing a project that was PUBLISHED through the door now CANCELS it (and 0534's test holds that). What 0511 replaces here is the LEGACY refusal of such a project,
    // `rejected` with `published_at` set, made before 0534: planted as the loader writes a row, the way no door makes one any more.
    await asOwner(null, async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query("UPDATE requests SET status = 'rejected', review_note = $2, reviewed_at = now(), reviewed_by = NULL WHERE id = $1", [row, note]);
    });
    return row;
  }
  await decide(row, 'rejected', note);
  return row;
};
/** The draft as core sends it to the door. */
const draftOf = (over = {}) => ({
  details: DETAILS + ' وتغيير الأبواب', cityId, regionId, districtId: null, lat: null, lng: null, locationUrl: '',
  projectTypeKey: null, contractScope: null, budgetMin: 0, budgetMax: 0, isUrgent: false, specs: {}, ...over,
});
const SQL_REPLACE = 'SELECT outcome, new_id FROM request_replace($1, $2, $3::jsonb, $4::smallint[], $5::jsonb, $6::jsonb)';
const replace = async (old, { who = 'customer', draft = {}, tradeIds = [trades[0]], site = [], insp = [] } = {}) => {
  // The edit as a customer makes it: the old words, one sentence more (the old project is excluded from the duplicate check).
  const was = (await db.query('SELECT details FROM requests WHERE id = $1', [old])).rows[0]?.details ?? DETAILS;
  return (await asApp(who, SQL_REPLACE, [old, `r511-new-${process.pid}-${++seq}`,
    JSON.stringify(draftOf({ details: `${was} وتم تعديل بعض البنود`, ...draft })), tradeIds, JSON.stringify(site), JSON.stringify(insp)]))[0];
};
const row = async (r) => (await db.query(
  `SELECT id, status::text AS status, published_at, deleted_at IS NOT NULL AS deleted, replaces, details, city_id, location_raw,
          review_note, posted_at, applications_count, customer_id FROM requests WHERE id = $1`, [r])).rows[0];
const tradesOf = async (r) => (await db.query('SELECT trade_id FROM request_trades WHERE request_id = $1 ORDER BY ordinal', [r])).rows.map((x) => x.trade_id);
const count = async (sql, params = []) => Number((await db.query(sql, params)).rows[0].count);
const projectsOf = (who) => count('SELECT count(*) FROM requests WHERE customer_id = $1', [id[who]]);
/** Each test starts clean: no project of the fixture accounts left from the last one (the duplicate check reads a whole day), no notice, no take. */
const fresh = async () => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM requests WHERE customer_id = ANY($1)', [Object.values(id)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
  await db.query("DELETE FROM rate_limits WHERE scope = 'request_replace'");
};
async function inbox(who) {
  return (await db.query(
    `SELECT n.title, n.body, n.type::text AS type, n.by_system, n.actor_id, n.opens::text AS opens, n.read FROM notifications n
      WHERE n.account_id = $1 ORDER BY n.created_at, n.id`, [id[who]])).rows;
}
/** The notices the fixtures made, cleared once the setup is done: what a test counts afterwards is the call's own. */
const quiet = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
const readAll = async () => { for (const m of ['modA', 'modB']) await asApp(m, 'SELECT notifications_mark_all_read()'); };
/** A finished public upload of `who`'s, and what holds it. */
const upload = async (who = 'customer') => {
  const n = ++seq;
  return (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at, public_url, public_key)
     VALUES ($1, 'public_image', $2, 'image/webp', 64, now(), $3, $4) RETURNING id`,
    [id[who], `incoming/${id[who]}/r511-${process.pid}-${n}.webp`, `https://files.mokawlon.com/public/images/r511-${process.pid}-${n}.webp`,
      `public/images/r511-${process.pid}-${n}.webp`])).rows[0].id;
};
const held = async (u) => (await db.query('SELECT held_by, detached_at IS NOT NULL AS let_go FROM uploads WHERE id = $1', [u])).rows[0];
const photosOf = async (r) => (await db.query(
  'SELECT kind::text AS kind, ordinal, url, upload_id FROM request_photos WHERE request_id = $1 ORDER BY kind, ordinal', [r])).rows;
/** A quote as the loader writes it (any state, no gate but the customer's own). */
const quote = (req, contractor, status = 'pending') => asOwner(null, async () => {
  await db.query("SELECT set_config('app.role','etl',true)");
  return (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at)
     VALUES ($1, $2, 'عرض', 250000, $3::application_status, CASE WHEN $3 = 'rejected' THEN now() END) RETURNING id`,
    [req, id[contractor], status])).rows[0].id;
});

describe('0511 the rule: nobody edits; only a refused or taken-down project is replaced', () => {
  test('DB-EDIT-LOCKED: a project that is open, closed by hand or waiting for its first review is `edit_locked`; nothing is written, nobody told', async () => {
    await fresh();
    const waiting = await born();
    const open = await born(); await decide(open, 'open');
    const closed = await born(); await decide(closed, 'open');
    await asApp('customer', "SELECT request_set_open($1, false)", [closed]);
    for (const [name, p] of [['waiting for its first review', waiting], ['open', open], ['closed by hand', closed]]) {
      const before = await projectsOf('customer'), told = await count('SELECT count(*) FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
      const r = await replace(p);
      assert.deepEqual([name, r.outcome, r.new_id], [name, 'edit_locked', null]);
      assert.equal(await projectsOf('customer'), before, `${name}: a project was written`);
      assert.equal((await row(p)).deleted, false, `${name}: the project was deleted`);
      assert.equal(await count('SELECT count(*) FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]), told, `${name}: somebody was told`);
    }
    assert.equal(await count("SELECT count(*) FROM rate_limits WHERE scope = 'request_replace' AND key = $1", [id.customer]), 0,
      'a project that is not replaceable spent the meter');
  });

  test('DB-EDIT-LOCKED: a hired project (in progress, completed, cancelled) is `edit_hired`, its own sentence, asked before `edit_locked`', async () => {
    await fresh();
    for (const [name, set] of [['in progress', "status = 'inProgress'"], ['completed', "status = 'completed', completed_at = now()"],
      ['cancelled', "status = 'closed', cancelled_at = now()"]]) {
      const p = await refused({ published: true });
      // The state the hire left it in, written as the loader writes (the doors that make it are other migrations').
      await asOwner(null, async () => { await db.query("SELECT set_config('app.role','etl',true)"); await db.query(`UPDATE requests SET ${set} WHERE id = $1`, [p]); });
      const r = await replace(p);
      assert.deepEqual([name, r.outcome, r.new_id], [name, 'edit_hired', null]);
      assert.equal((await row(p)).deleted, false);
    }
  });

  test('not yours, not there and deleted by its owner are ONE answer, `unknown`; and no session is refused 42501 before the project is read', async () => {
    await fresh();
    const mine = await refused();
    assert.equal((await replace(mine, { who: 'other' })).outcome, 'unknown', 'a stranger\'s call was answered otherwise');
    assert.equal((await replace('00000000-0000-4000-8000-000000000000')).outcome, 'unknown');
    const gone = await born(); await asApp('customer', 'SELECT request_withdraw($1)', [gone]);
    assert.equal((await replace(gone)).outcome, 'unknown', 'a project its owner deleted is not there');
    assert.deepEqual(await refusal(() => db.query(SQL_REPLACE, [mine, 'x', '{}', [], '[]', '[]'])), { code: '42501', constraint: null });
  });

  test('`replaces` is written by request_replace alone: the app role has no grant to set it, on an insert or an update', async () => {
    await fresh();
    const old = await refused(), other = await born();
    assert.deepEqual(await refusal(() => asApp('customer', 'UPDATE requests SET replaces = $2 WHERE id = $1', [other, old])), { code: '42501', constraint: null });
    assert.deepEqual(await refusal(() => asApp('customer',
      "INSERT INTO requests (customer_id, slug, details, replaces) VALUES (app_account_id(), 'r511-forged-' || $2, 'مشروع مزور يدعي أنه بديل', $1)", [old, `${process.pid}-${++seq}`])),
    { code: '42501', constraint: null });
    assert.equal((await row(other)).replaces, null);
    // The app may read it: its own replacement is found through it.
    const made = await replace(old);
    assert.equal((await asApp('customer', 'SELECT replaces FROM requests WHERE id = $1', [made.new_id]))[0].replaces, old);
  });
});

describe('0511 the replacement', () => {
  test('DB-REPLACE: one transaction: a new pending project (never published) with the edited content, trades and both galleries, linked to the old, which is deleted and erased of nothing', async () => {
    await fresh();
    const old = await refused({ published: true });
    const u1 = await upload(), u2 = await upload(), u3 = await upload();
    await asApp('customer', 'SELECT * FROM request_photos_set($1, $2::uuid[], $3::uuid[])', [old, [u1, u2], [u3]]);
    const was = await row(old);
    assert.deepEqual([was.status, was.deleted, was.published_at !== null], ['rejected', false, true], 'the fixture: refused after publication');
    const u4 = await upload();
    const r = await replace(old, { tradeIds: [trades[1], trades[2]], site: [{ upload: u1 }], insp: [{ upload: u4 }, { upload: u3 }],
      draft: { details: 'ترميم واجهة فيلا بالكامل مع تغيير لون الدهان للأسوار', budgetMin: 1000, budgetMax: 5000, isUrgent: true, specs: { floors: 2 } } });
    assert.equal(r.outcome, 'replaced');
    const nu = await row(r.new_id), od = await row(old);
    assert.notEqual(r.new_id, old);
    assert.deepEqual([nu.status, nu.published_at, nu.deleted, nu.replaces, nu.customer_id, nu.applications_count],
      ['pending', null, false, old, id.customer, 0], 'the new project is not a fresh pending one linked to the old');
    assert.equal(nu.details, 'ترميم واجهة فيلا بالكامل مع تغيير لون الدهان للأسوار');
    assert.deepEqual((await db.query('SELECT budget_min::int AS lo, budget_max::int AS hi, is_urgent, specs FROM requests WHERE id = $1', [r.new_id])).rows[0],
      { lo: 1000, hi: 5000, is_urgent: true, specs: { floors: 2 } });
    assert.deepEqual(await tradesOf(r.new_id), [trades[1], trades[2]]);
    assert.deepEqual((await photosOf(r.new_id)).map((p) => [p.kind, p.ordinal, p.upload_id]),
      [['inspiration', 1, u4], ['inspiration', 2, u3], ['site', 1, u1]]);
    // The old one is MARKED, nothing erased: its row, its refusal, its note, its trades.
    assert.deepEqual([od.deleted, od.status, od.review_note, od.published_at !== null, od.replaces], [true, 'rejected', 'اذكر المدينة والمساحة', true, null]);
    assert.deepEqual(await tradesOf(old), [trades[0]], 'the old project\'s trades were erased');
    // The photograph the new one dropped is let go; the ones it kept are held (by the new rows alone now).
    assert.deepEqual([await held(u1), await held(u2), await held(u3), await held(u4)].map((h) => [h.held_by, h.let_go]),
      [[1, false], [0, true], [1, false], [1, false]]);
  });

  test('DB-REPLACE-PHOTO-ORDER: an upload the form kept is attached to the new project after the transaction, `detached_at` NULL; the old rows no longer hold it', async () => {
    await fresh();
    const old = await refused();
    const u = await upload();
    await asApp('customer', 'SELECT * FROM request_photos_set($1, $2::uuid[], $3::uuid[])', [old, [u], []]);
    assert.equal((await held(u)).held_by, 1, 'the fixture: the old project holds it');
    const r = await replace(old, { site: [{ upload: u }] });
    assert.equal(r.outcome, 'replaced');
    assert.deepEqual(await held(u), { held_by: 1, let_go: false });
    assert.deepEqual((await photosOf(old)).map((p) => p.upload_id), [null], 'the old row still claims the upload');
    assert.deepEqual((await photosOf(r.new_id)).map((p) => p.upload_id), [u]);
  });

  test('DB-REPLACE-KEEPS-LOADED-PHOTO: a photograph the migration carried over as an address is kept by its address, in its own gallery', async () => {
    await fresh();
    const old = await refused();
    await asOwner(null, async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES
        ($1, 'site', 1, 'https://old.example/site1.jpg'), ($1, 'site', 2, 'https://old.example/site2.jpg'), ($1, 'inspiration', 1, 'https://old.example/idea1.jpg')`, [old]);
    });
    const r = await replace(old, { site: [{ keep: 'https://old.example/site2.jpg' }], insp: [{ keep: 'https://old.example/idea1.jpg' }] });
    assert.equal(r.outcome, 'replaced');
    assert.deepEqual((await photosOf(r.new_id)).map((p) => [p.kind, p.ordinal, p.url, p.upload_id]),
      [['inspiration', 1, 'https://old.example/idea1.jpg', null], ['site', 1, 'https://old.example/site2.jpg', null]]);
    // A kept address the old project never held, or held in the other gallery, is refused by name and nothing is written.
    const old2 = await refused();
    await asOwner(null, async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query("INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1, 'site', 1, 'https://old.example/only-site.jpg')", [old2]);
    });
    const before = await projectsOf('customer');
    assert.equal((await replace(old2, { insp: [{ keep: 'https://old.example/only-site.jpg' }] })).outcome, 'photo_gone');
    assert.equal((await replace(old2, { site: [{ keep: 'https://old.example/never-held.jpg' }] })).outcome, 'photo_gone');
    assert.equal(await projectsOf('customer'), before, 'a refused replacement left a project behind');
    assert.equal((await row(old2)).deleted, false);
  });

  test('DB-REPLACE-ATOMIC: a refusal anywhere leaves the old project live, nothing created, nobody told, the meter uncharged — whoever calls', async () => {
    await fresh();
    const old = await refused();
    const before = await projectsOf('customer');
    const told = await count('SELECT count(*) FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
    // An upload that is not the caller's: refused after the project row, its trades and the meter were written.
    const theirs = await upload('other');
    const r = await replace(old, { site: [{ upload: theirs }] });
    assert.deepEqual([r.outcome, r.new_id], ['unknown_photo', null]);
    assert.equal((await replace(old, { site: Array.from({ length: 7 }, () => ({ upload: theirs })) })).outcome, 'too_many_photos');
    assert.equal((await replace(old, { site: [{ upload: theirs }, { upload: theirs }] })).outcome, 'duplicate_photo');
    assert.equal(await projectsOf('customer'), before, 'a refused replacement left a project');
    assert.equal((await row(old)).deleted, false, 'the old project was deleted by a refused replacement');
    assert.equal(await count('SELECT count(*) FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]), told, 'a refused replacement told somebody');
    assert.equal(await count("SELECT count(*) FROM rate_limits WHERE scope = 'request_replace' AND key = $1", [id.customer]), 0,
      'a refused replacement was charged to the meter');
  });

  test('DB-REPLACE-DUP-24H: refused an hour after posting, details changed by one word: one new pending project and no `duplicate_request`; the NEW project is then a duplicate of a copy', async () => {
    await fresh();
    const text = 'ترميم واجهة فيلا مع دهان خارجي للأسوار وتركيب مظلة للمدخل وتغيير الأبواب الخارجية في حي النرجس بالرياض';
    const old = await refused({ details: text });
    await db.query("UPDATE requests SET posted_at = now() - interval '1 hour' WHERE id = $1", [old]);
    const r = await replace(old, { draft: { details: text.replace('الأبواب', 'البوابات') } });
    assert.equal(r.outcome, 'replaced', 'the replacement was refused as a duplicate of the project it replaces');
    // Another live project of the same customer, the same trades, almost the same words, within the day: refused, as D3 refuses it.
    const second = await refused({ details: 'دهان الجدران الداخلية لشقة من ثلاث غرف' });
    const dup = await replace(second, { draft: { details: text.replace('الأبواب', 'البوابات') + ' ' } });
    assert.deepEqual([dup.outcome, dup.new_id], ['duplicate_request', null]);
    assert.equal((await row(second)).deleted, false);
    assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [second]), 0);
  });

  test('DB-REPLACE-OFFERS: the old project\'s offers are ended and refused by name, their booked visits ended, each contractor told once; the new project starts empty and takes an offer once published', async () => {
    await fresh();
    const old = await refused({ published: true });
    const q1 = await quote(old, 'contractor1'), q2 = await quote(old, 'contractor2', 'pending');
    await asOwner(null, async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query("UPDATE applications SET visit_status = 'confirmed', visit_at = now() + interval '2 days' WHERE id = $1", [q1]);
      await db.query('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [old, id.other]);
    });
    await quiet();
    const r = await replace(old);
    assert.equal(r.outcome, 'replaced');
    for (const q of [q1, q2]) {
      const a = (await db.query('SELECT status::text AS status, decided_at IS NOT NULL AS decided, visit_status::text AS visit, lost_to_hire_at FROM applications WHERE id = $1', [q])).rows[0];
      assert.deepEqual(a, { status: 'rejected', decided: true, visit: 'none', lost_to_hire_at: null }, 'an offer on the deleted project was left live');
    }
    for (const c of ['contractor1', 'contractor2']) {
      const box = await inbox(c);
      assert.deepEqual(box.map((n) => [n.title, n.type, n.by_system, n.actor_id, n.opens, n.read]),
        [[DELETED, 'requestUpdate', false, id.customer, 'myOffers', false]], `${c} was not told once of the deletion`);
      // 0521: the deletion's notice is request_withdraw_tells_applicants', which runs BEFORE this function ends the offers' visits, ends the live one itself and says so in the same line.
      assert.equal(box[0].body, c === 'contractor1' ? 'تم حذف طلب طرف الذي قدّمت عليه، وأُلغيت المعاينة' : 'تم حذف طلب طرف الذي قدّمت عليه');
    }
    assert.equal((await inbox('customer')).length, 0, 'the customer who acted was told');
    assert.equal(await count('SELECT count(*) FROM applications WHERE request_id = $1', [r.new_id]), 0, 'the new project has offers');
    assert.equal(await count('SELECT count(*) FROM request_invitations WHERE request_id = $1', [r.new_id]), 0, 'the new project has invitations');
    // Published, it takes an offer from the contractor whose offer on the old one is closed for good (a different project).
    await decide(r.new_id, 'open');
    await asApp('contractor1', "INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, app_account_id(), 'عرض جديد', 1000)", [r.new_id])
      .then(() => assert.ok(true), (e) => assert.fail(`an offer on the new project was refused: ${e.message}`));
  });

  test('DB-REPLACE-NO-EDIT-NOTICE: a replacement writes none of the edit notice (request_edit_tells_applicants): «تم تعديل تفاصيل الطلب» reaches nobody', async () => {
    await fresh();
    const old = await refused({ published: true });
    await quote(old, 'contractor1');
    await quiet();
    await replace(old);
    assert.equal(await count("SELECT count(*) FROM notifications WHERE title = 'تم تعديل تفاصيل الطلب' AND account_id = ANY($1)", [Object.values(id)]), 0);
  });

  test('DB-REPLACE-TELLS-EACH-MODERATOR: a moderator who read the digest 5 minutes ago gets an unread notice of their own; the replacing customer and a revoked moderator none', async () => {
    await fresh();
    const old = await refused();
    await readAll();
    await db.query("UPDATE notifications SET created_at = now() - interval '5 minutes' WHERE account_id = ANY($1)", [Object.values(id)]);
    const r = await replace(old);
    assert.equal(r.outcome, 'replaced');
    for (const m of ['modA', 'modB']) {
      const box = await inbox(m);
      const mine = box.filter((n) => n.title === BACK);
      assert.equal(mine.length, 1, `${m} was not told of the replacement on its own`);
      assert.deepEqual([mine[0].type, mine[0].by_system, mine[0].actor_id, mine[0].opens, mine[0].read], ['system', true, null, 'projectQueue', false]);
      assert.equal(mine[0].body, 'أُعيد إرسال المشروع "ترميم واجهة فيلا مع دهان خارجي للأسوار…" وهو بانتظار المراجعة في قائمة المشاريع.');
      assert.equal(Number((await db.query('SELECT count(*) FROM outbox WHERE dedupe_key = (SELECT \'push:\' || id FROM notifications WHERE account_id = $1 AND title = $2)', [id[m], BACK])).rows[0].count), 1,
        `${m}'s notice has no push queued`);
    }
    assert.equal((await inbox('customer')).filter((n) => n.title === BACK || n.title === DIGEST).length, 0, 'the customer who sent it was told');
    assert.equal((await inbox('revoked')).length, 0, 'a revoked moderator was told');
    // CONTROL: a brand-new project (no `replaces`) still rides the digest, which a moderator who read it is told again of (0509) —
    // and a replacement is never that digest, so the digest's check cannot answer for it.
    await quiet();
    await born();
    assert.deepEqual((await inbox('modA')).map((n) => n.title), [DIGEST], 'CONTROL: a new project did not ride the digest');
  });

  test('ETL CONTROL: a loaded replacement row tells nobody (every notice skips the loader by design); the proof above is a non-ETL write', async () => {
    await fresh();
    const old = await refused();
    await quiet();
    await asOwner('customer', async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query("INSERT INTO requests (customer_id, slug, details, replaces) VALUES ($1, $2, 'مشروع محمل بديل لمشروع سابق', $3)", [id.customer, `r511-etl-${process.pid}-${++seq}`, old]);
    });
    assert.equal(await count('SELECT count(*) FROM notifications WHERE account_id = ANY($1)', [[id.modA, id.modB]]), 0);
  });

  test('DB-REPLACE-NOREASON: a refusal with no reason is replaceable, and so is one refused at its first review', async () => {
    await fresh();
    const noReason = await refused({ note: '' });
    assert.equal((await row(noReason)).review_note, '');
    assert.equal((await replace(noReason)).outcome, 'replaced');
    const first = await refused();
    assert.equal((await row(first)).published_at, null, 'the fixture: refused before it was ever published');
    assert.equal((await replace(first)).outcome, 'replaced');
  });

  test('DB-REPLACE-FIRST-REVIEW / DB-REPLACE-EDGES: a refusal on the first review, a loaded place no city matched, and the back of the queue', async () => {
    await fresh();
    const loaded = await asOwner('customer', async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      return (await db.query(
        "INSERT INTO requests (customer_id, slug, details, location_raw) VALUES ($1, $2, $3, 'حي مجهول في مدينة لم تُطابق') RETURNING id",
        [id.customer, `r511-loaded-${process.pid}-${++seq}`, DETAILS])).rows[0].id;
    });
    await decide(loaded, 'rejected', 'x');
    const r = await replace(loaded, { draft: { cityId: null, regionId: null } });
    assert.equal((await row(r.new_id)).location_raw, 'حي مجهول في مدينة لم تُطابق', 'the loaded place was lost');
    const old2 = await asOwner('customer', async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      return (await db.query(
        "INSERT INTO requests (customer_id, slug, details, location_raw) VALUES ($1, $2, $3, 'حي مجهول في مدينة لم تُطابق') RETURNING id",
        [id.customer, `r511-loaded2-${process.pid}-${++seq}`, DETAILS + ' ثانية'])).rows[0].id;
    });
    await decide(old2, 'rejected', 'x');
    const r2 = await replace(old2, { draft: { details: 'مشروع مختلف تمامًا عن السابق بكلمات أخرى وتفاصيل مغايرة للمقاولين' } });
    const nu = await row(r2.new_id);
    assert.deepEqual([nu.city_id, nu.location_raw], [cityId, null], 'a city named by the draft kept the old unmatched place beside it (requests_check)');
    // The back of the oldest-first queue: posted now, after every project the moderators already had.
    assert.ok(new Date(nu.posted_at) >= new Date((await row(old2)).posted_at), 'the replacement kept the old project\'s place in the queue');
  });

  test('DB-REPLACE-METER: four replacements an hour, then `replace_limit` with nothing written; a refused one is not charged; the take is inside the door\'s sub-transaction', async () => {
    await fresh();
    const olds = [];
    for (let i = 0; i < 5; i++) olds.push(await refused());
    // Charged only by a replacement that happened: refusals first, three of them, then four go through.
    const theirs = await upload('other');
    for (let i = 0; i < 3; i++) assert.equal((await replace(olds[4], { site: [{ upload: theirs }] })).outcome, 'unknown_photo');
    for (let i = 0; i < 4; i++) assert.equal((await replace(olds[i])).outcome, 'replaced', `replacement ${i + 1} of 4`);
    const before = await projectsOf('customer');
    const fifth = await replace(olds[4]);
    assert.deepEqual([fifth.outcome, fifth.new_id], ['replace_limit', null]);
    assert.equal(await projectsOf('customer'), before, 'a replacement past the limit wrote a project');
    assert.equal((await row(olds[4])).deleted, false);
    // The meter reads the hour: spent, a REPLACED project is still answered by its first answer (no meter at all).
    assert.equal((await replace(olds[0])).outcome, 'already_replaced');
  });

  test('already_replaced: a second call answers the first one\'s id; two released together are one new project and the same id', async () => {
    await fresh();
    const old = await refused();
    const first = await replace(old);
    const again = await replace(old);
    assert.deepEqual([again.outcome, again.new_id], ['already_replaced', first.new_id]);
    assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old]), 1);
    // Released together: the second waits at the old project's lock, then meets the first one's row.
    const old2 = await refused({ details: 'مشروع ثان للاختبار المتزامن لإعادة الإرسال بعد الرفض من المشرف' });
    const a = await openedAs('customer'), b = await openedAs('customer');
    try {
      const call = (c) => c.c.query(SQL_REPLACE, [old2, `r511-twice-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]']);
      const pa = call(a);
      const ra = (await pa).rows[0];
      const pb = settle(call(b));
      assert.equal(await waitBlocked(b.pid), true, 'the second call did not queue at the old project');
      await a.c.query('COMMIT');
      const rb = await pb;
      assert.deepEqual([ra.outcome, rb.v?.outcome], ['replaced', 'already_replaced']);
      assert.equal(rb.v?.new_id, ra.new_id);
      assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old2]), 1);
    } finally { await closeAll(a, b); }
  });

  test('a replacement is never undone by a moderator: request_review of the old project answers `request_reviewable`', async () => {
    await fresh();
    const old = await refused();
    await replace(old);
    assert.deepEqual(await refusal(() => decide(old, 'open')), { code: '23503', constraint: 'request_reviewable' });
  });
});

// The race: the project's own row, taken by both. Each overlap is MADE and PROVEN (the waiter is seen queued on a lock in pg_locks
// before the other commits), so a pass is the order of the locks and not timing.
const settle = (promise, ms = 10000) => Promise.race([
  promise.then((r) => ({ ok: true, v: r?.rows?.[0] ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
/** A transaction of `who`'s, signed in on the app's door (with their session), started and not finished. */
const openedAs = async (who) => {
  const c = new pg.Client({ connectionString: APP_URL });
  await c.connect();
  await c.query('BEGIN');
  await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [id[who], session[who]]);
  return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
};
const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };

describe('0511 races', () => {
  test('DB-REPLACE-AFTER-PUTBACK (a): the moderator puts the project back first: the replacement waits for the row, then finds it open and is `edit_locked`; nothing is deleted', async () => {
    await fresh();
    const old = await refused({ published: true });
    const mod = await openedAs('modA'), cust = await openedAs('customer');
    try {
      await mod.c.query('SELECT request_review($1, $2::request_status, NULL)', [old, 'open']);   // done, not committed
      const waiter = settle(cust.c.query(SQL_REPLACE, [old, `r511-race-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]']));
      assert.equal(await waitBlocked(cust.pid), true, 'the replacement did not queue at the project\'s row');
      await mod.c.query('COMMIT');
      const out = await waiter;
      assert.deepEqual([out.ok, out.v?.outcome, out.v?.new_id], [true, 'edit_locked', null]);
      const after = await row(old);
      assert.deepEqual([after.status, after.deleted], ['open', false], 'the replacement deleted a project the moderator had put back');
      assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old]), 0);
    } finally { await closeAll(mod, cust); }
  });

  test('DB-REPLACE-AFTER-PUTBACK (b): the replacement first: the moderator\'s put-back waits for the row, then finds a deleted project and answers `request_reviewable`', async () => {
    await fresh();
    const old = await refused({ published: true });
    const mod = await openedAs('modA'), cust = await openedAs('customer');
    try {
      const made = (await cust.c.query(SQL_REPLACE, [old, `r511-race2-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]'])).rows[0];
      assert.equal(made.outcome, 'replaced', 'the fixture');
      const waiter = settle(mod.c.query('SELECT request_review($1, $2::request_status, NULL)', [old, 'open']));
      assert.equal(await waitBlocked(mod.pid), true, 'the put-back did not queue at the project\'s row');
      await cust.c.query('COMMIT');
      assert.deepEqual(await waiter, { code: '23503', constraint: 'request_reviewable' });
      assert.equal((await row(old)).status, 'rejected', 'a put-back brought the replaced project back');
    } finally { await closeAll(mod, cust); }
  });
});

describe('0511 the replacement and an account that leaves (the review\'s L2)', () => {
  // request_replace used to lock the project and then the customer's account (the new row's INSERT reads the owner FOR SHARE); account_delete locks the
  // account and then every `open` project, and a takedown keeps status `open`: a cycle, 40P01. The door's first statement is now the account, FOR SHARE.
  const leaving = async (who) => {
    const old = await born(who); await decide(old, 'open');
    const rid = (await db.query('SELECT gen_random_uuid() AS g')).rows[0].g;
    await asApp('reporter', `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
      VALUES ($1, app_account_id(), $2, 'askedService', 'offensive', $3, 'محتوى مسيء')`, [rid, id[who], old]);
    await asApp('modA', "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rid]);
    assert.equal((await row(old)).deleted, true, 'the fixture: taken down, status still open');
    return old;
  };
  const deleter = async (who) => {
    const c = new pg.Client({ connectionString: OWNER_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)", [id[who], session[who]]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };

  test('DB-REPLACE-DELETE-RACE (a): the deletion first (it holds the account): the replacement waits at its FIRST statement, no deadlock, and is `unknown` once the account has left', async () => {
    await fresh();
    const old = await leaving('leaverA');
    const del = await deleter('leaverA'), cust = await openedAs('leaverA');
    try {
      await del.c.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [id.leaverA]);   // account_delete's own first statement
      const rep = settle(cust.c.query(SQL_REPLACE, [old, `r511-dl-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]']), 15000);
      assert.equal(await waitBlocked(cust.pid), true, 'the replacement did not queue');
      // A waiter takes the tuple lock of the row it is queued for: it is queued for the ACCOUNT's row, and for no project's.
      const queuedOn = (await db.query('SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = \'tuple\' AND granted ORDER BY 1', [cust.pid])).rows.map((r) => r.t);
      assert.deepEqual(queuedOn, ['accounts'], 'the replacement waited at something other than the account: a project\'s row held first is the cycle');
      const gone = settle(del.c.query('SELECT account_delete($1)', [id.leaverA]), 15000);
      const [a, d] = await Promise.all([gone, (async () => { await sleep(300); await del.c.query('COMMIT'); return 'committed'; })()]);
      assert.equal(a.ok, true, `the deletion: ${JSON.stringify(a)}`);
      assert.equal(d, 'committed');
      const out = await rep;
      assert.ok(out.code !== '40P01', 'deadlock detected');
      assert.deepEqual([out.ok, out.v?.outcome, out.v?.new_id], [true, 'unknown', null], JSON.stringify(out));
      assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old]), 0, 'a project was made for an account that left');
    } finally { await closeAll(del, cust); }
  });

  test('DB-REPLACE-DELETE-RACE (b): the replacement first: the deletion waits for it at the account, no deadlock, and both finish', async () => {
    await fresh();
    const old = await leaving('leaverB');
    const del = await deleter('leaverB'), cust = await openedAs('leaverB');
    try {
      const made = (await cust.c.query(SQL_REPLACE, [old, `r511-dl2-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]'])).rows[0];
      assert.equal(made.outcome, 'replaced', 'the fixture');                       // done, not committed
      const gone = settle(del.c.query('SELECT account_delete($1)', [id.leaverB]), 15000);
      assert.equal(await waitBlocked(del.pid), true, 'the deletion did not queue at the account');
      await cust.c.query('COMMIT');
      const g = await gone;
      assert.equal(g.ok, true, `the deletion: ${JSON.stringify(g)}`);
      assert.ok(g.code !== '40P01', 'deadlock detected');
      await del.c.query('COMMIT');
      assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old]), 1, 'the replacement did not stand');
    } finally { await closeAll(del, cust); }
  });
});

describe('0511 a report\'s takedown', () => {
  const report = async (customerOf, req) => {
    const rid = (await db.query('SELECT gen_random_uuid() AS g')).rows[0].g;
    await asApp('reporter', `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
      VALUES ($1, app_account_id(), $2, 'askedService', 'offensive', $3, 'محتوى مسيء')`, [rid, id[customerOf], req]);
    return rid;
  };
  const takeDown = (rid, who = 'modA') => asApp(who, "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rid]);

  test('DB-REPLACE-REPORT-TAKEDOWN: a project hidden after a report is replaced like a refused one; its contractors are told once; the old one can never be restored', async () => {
    await fresh();
    // 0521 (B7 review A, MEDIUM-1): the customer's name is TWO words, and the notices name him by the FIRST («طرف»), as every other deletion does; a live visit on one offer, and an
    // invited contractor who never quoted. The name is put back at the end: the other tests of this file name the customer «طرف».
    await db.query("UPDATE accounts SET name = 'طرف الاختبار' WHERE id = $1", [id.customer]);
    try {
    const old = await born(); await decide(old, 'open');
    const q1 = await quote(old, 'contractor1');
    await quote(old, 'contractor2');
    await asOwner(null, async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query("UPDATE applications SET visit_status = 'proposed', visit_at = now() + interval '2 days' WHERE id = $1", [q1]);
      await db.query('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [old, id.other]);
    });
    const rid = await report('customer', old);
    await takeDown(rid);
    assert.equal((await row(old)).deleted, true, 'the fixture: hidden by the takedown');
    // 0534 (MOD-CANCEL, trap T-4): a report's takedown of a project that was PUBLISHED now CANCELS it before it is replaced, so the contractors and the invitee were told BY THE CANCEL
    // (W2 and W3, the owner's words, with the visit clause on the offer whose visit ended), the offers are already rejected and the visit already ended: the replacement tells nobody a second
    // time. The takedown's notices are read here BEFORE `quiet()`; the replace door's OWN visit clause is the next test's (a visit planted after the takedown, on a project the cancel did not take).
    // (the first publication's announcement, «مشروع جديد …», is in the inbox too: it is not the cancel's)
    const cancelTold = async (who) => (await inbox(who)).filter((n) => n.title === 'تم إلغاء المشروع').map((n) => [n.title, n.body, n.opens]);
    assert.deepEqual(await cancelTold('contractor1'),
      [['تم إلغاء المشروع', 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك وأُلغيت المعاينة.', 'myOffers']], 'the cancel told the contractor who held a visit, once, with the clause');
    assert.deepEqual(await cancelTold('contractor2'),
      [['تم إلغاء المشروع', 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك.', 'myOffers']]);
    assert.deepEqual(await cancelTold('other'),
      [['تم إلغاء المشروع', 'تم إلغاء المشروع الذي دُعيت إليه بقرار من المشرف.', null]], 'the invited contractor who never quoted: W3, once');
    assert.deepEqual((await db.query("SELECT status::text AS s, visit_status::text AS v, cancelled_by_moderator_at IS NOT NULL AS m FROM applications WHERE request_id = $1 ORDER BY id", [old])).rows,
      [{ s: 'rejected', v: 'none', m: true }, { s: 'rejected', v: 'none', m: true }], 'the cancel closed both offers and ended the visit');
    await quiet();
    // The hidden project is read by its owner, to be prefilled (the one-row read is the API's: core's myRequestById).
    const r = await replace(old);
    assert.equal(r.outcome, 'replaced');
    const nu = await row(r.new_id);
    assert.deepEqual([nu.status, nu.published_at, nu.replaces], ['pending', null, old]);
    for (const who of ['contractor1', 'contractor2', 'other']) assert.deepEqual(await inbox(who), [], `${who}: the replacement told a second time what the cancel had told`);
    // MD12: restoring that takedown is refused by name, and the old project stays deleted.
    assert.deepEqual(await refusal(() => asApp('modB', 'SELECT report_restore($1)', [rid])), { code: '23514', constraint: 'restore_replaced' });
    assert.equal((await row(old)).deleted, true);
    assert.equal((await db.query('SELECT status::text AS s FROM reports WHERE id = $1', [rid])).rows[0].s, 'resolved', 'the refused restore dismissed the report');
    } finally { await db.query("UPDATE accounts SET name = 'طرف' WHERE id = $1", [id.customer]); }
  });

  test('DB-REPLACE-REPORT-TAKEDOWN (the replace door\'s own clause, 0534): a project the cancel does NOT take (a legacy refusal, rejected with published_at set) that a report only HID, with a visit planted AFTER the takedown, tells its holders as the replacement ends the visit: «وأُلغيت المعاينة» only on the offer whose visit it ended, the invitee once', async () => {
    await fresh();
    await db.query("UPDATE accounts SET name = 'طرف الاختبار' WHERE id = $1", [id.customer]);
    try {
    const old = await refused({ published: true });
    const q1 = await quote(old, 'contractor1');
    await quote(old, 'contractor2');
    const rid = await report('customer', old);
    await takeDown(rid);
    assert.deepEqual([(await row(old)).deleted, (await db.query('SELECT cancelled_by_moderator_at AS m FROM requests WHERE id = $1', [old])).rows[0].m], [true, null], 'the fixture: hidden by the takedown, NOT cancelled (a refused project is not open)');
    await asOwner(null, async () => {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query("UPDATE applications SET visit_status = 'proposed', visit_at = now() + interval '2 days' WHERE id = $1", [q1]);
      await db.query('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [old, id.other]);
    });
    await quiet();
    const r = await replace(old);
    assert.equal(r.outcome, 'replaced');
    assert.deepEqual((await inbox('contractor1')).map((n) => [n.title, n.body, n.opens]),
      [[DELETED, 'تم حذف طلب طرف الذي قدّمت عليه، وأُلغيت المعاينة', 'myOffers']], 'the hidden project\'s contractor was not told once, with the visit he held');
    assert.deepEqual((await inbox('contractor2')).map((n) => [n.title, n.body, n.opens]),
      [[DELETED, 'تم حذف طلب طرف الذي قدّمت عليه', 'myOffers']], 'a contractor with no visit was told of one');
    assert.deepEqual((await inbox('other')).map((n) => [n.title, n.body, n.opens]),
      [[DELETED, 'تم حذف طلب طرف الذي دُعيت إليه', null]], 'the invited contractor who never quoted was not told once');
    assert.deepEqual((await db.query("SELECT status::text AS s, visit_status::text AS v FROM applications WHERE request_id = $1 ORDER BY id", [old])).rows,
      [{ s: 'rejected', v: 'none' }, { s: 'rejected', v: 'none' }], 'an offer of the replaced project was left live, or its visit kept');
    assert.deepEqual(await refusal(() => asApp('modB', 'SELECT report_restore($1)', [rid])), { code: '23514', constraint: 'restore_replaced' });
    } finally { await db.query("UPDATE accounts SET name = 'طرف' WHERE id = $1", [id.customer]); }
  });

  test('DB-REPLACE-EDGES: an account that became a contractor since its project was taken down is refused by 0369\'s trigger, by name, and nothing is left', async () => {
    await fresh();
    const old = await born(); await decide(old, 'open');
    const rid = await report('customer', old);
    await takeDown(rid);
    // 0457 lets an account become a contractor only while it holds no LIVE project: a takedown is one that holds none.
    await asOwner(null, async () => { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.customer]); });
    try {
      const before = await projectsOf('customer');
      assert.deepEqual(await refusal(() => replace(old)), { code: '42501', constraint: 'not_a_customer' });
      assert.equal(await projectsOf('customer'), before);
      assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old]), 0);
    } finally {
      await asOwner(null, async () => { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM contractor_profiles WHERE account_id = $1', [id.customer]); });
    }
  });

  test('CONTROL: a takedown that was NOT replaced is still restored as before (0400); one a customer deleted themselves is `unknown`', async () => {
    await fresh();
    // 0534: a takedown of a project that was PUBLISHED and is open CANCELS it, and its restore is refused (`restore_cancelled`: 0534's test); the takedown that is restored is one that only HID the project.
    const old = await born();
    const rid = await report('customer', old);
    await takeDown(rid);
    await asApp('modB', 'SELECT report_restore($1)', [rid]);
    assert.equal((await row(old)).deleted, false, 'CONTROL: a restore of a project nobody replaced did not put it back');
    const cancelled = await born(); await decide(cancelled, 'open');
    const rid2 = await report('customer', cancelled);
    await takeDown(rid2);
    assert.deepEqual(await refusal(() => asApp('modB', 'SELECT report_restore($1)', [rid2])), { code: '23514', constraint: 'restore_cancelled' }, 'the takedown of a published project cancelled it: no restore');
    assert.equal((await row(cancelled)).deleted, true);
    const mine = await born(); await asApp('customer', 'SELECT request_withdraw($1)', [mine]);
    assert.equal((await replace(mine)).outcome, 'unknown');
  });

  // THE REVIEW'S M1: a replacement of a takedown holds the old row and never writes it, so a restore that read its report first must wait for the
  // replacement's commit AT THE PROJECT'S ROW and then see the successor, not wake up at its own UPDATE, find the takedown's stamp still true and
  // bring the replaced project back beside its replacement. Each overlap is MADE and PROVEN (the second door queued in pg_locks) before the first commits.
  test('DB-REPLACE-RESTORE-RACE (a): the replacement first: the moderator\'s restore waits for its commit and answers `restore_replaced`; the old project stays deleted, one live project', async () => {
    await fresh();
    const old = await born();                                                       // 0534: a project the takedown only HIDES (waiting for its first review); a published one is cancelled and never restored
    const rid = await report('customer', old);
    await takeDown(rid);
    const cust = await openedAs('customer'), mod = await openedAs('modB');
    try {
      const made = (await cust.c.query(SQL_REPLACE, [old, `r511-rr-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]'])).rows[0];
      assert.equal(made.outcome, 'replaced', 'the fixture');                       // done, not committed
      const waiter = settle(mod.c.query('SELECT report_restore($1)', [rid]));
      assert.equal(await waitBlocked(mod.pid), true, 'the restore did not queue at the project\'s row');
      await cust.c.query('COMMIT');
      assert.deepEqual(await waiter, { code: '23514', constraint: 'restore_replaced' });
      assert.equal((await row(old)).deleted, true, 'the restore brought the replaced project back');
      assert.equal(await count('SELECT count(*) FROM requests WHERE customer_id = $1 AND deleted_at IS NULL', [id.customer]), 1, 'two live projects');
    } finally { await closeAll(cust, mod); }
  });

  test('DB-REPLACE-RESTORE-RACE (b): the restore first: the replacement waits for its commit and answers `edit_locked` (the project is live again); no successor', async () => {
    await fresh();
    const old = await born();                                                       // 0534: as (a): only a hidden, never-published project is put back
    const rid = await report('customer', old);
    await takeDown(rid);
    const cust = await openedAs('customer'), mod = await openedAs('modB');
    try {
      await mod.c.query('SELECT report_restore($1)', [rid]);                       // done, not committed
      const waiter = settle(cust.c.query(SQL_REPLACE, [old, `r511-rr2-${process.pid}-${++seq}`, JSON.stringify(draftOf()), [trades[0]], '[]', '[]']));
      assert.equal(await waitBlocked(cust.pid), true, 'the replacement did not queue at the project\'s row');
      await mod.c.query('COMMIT');
      const out = await waiter;
      assert.deepEqual([out.ok, out.v?.outcome, out.v?.new_id], [true, 'edit_locked', null]);
      assert.equal((await row(old)).deleted, false, 'the restore did not stand');
      assert.equal(await count('SELECT count(*) FROM requests WHERE replaces = $1', [old]), 0);
    } finally { await closeAll(cust, mod); }
  });

  // L1: the takedown's replacement lets go of the old project's uploads, as request_withdraw does for a refused one.
  test('DB-REPLACE-TAKEDOWN-UPLOADS: a photograph the edit dropped is let go (held by nothing), one it kept is held by the NEW row alone, and the old rows claim nothing', async () => {
    await fresh();
    const old = await born(); await decide(old, 'open');
    const kept = await upload(), dropped = await upload();
    await asApp('customer', 'SELECT * FROM request_photos_set($1, $2::uuid[], $3::uuid[])', [old, [kept, dropped], []]);
    assert.deepEqual([(await held(kept)).held_by, (await held(dropped)).held_by], [1, 1], 'the fixture: the old project holds both');
    const rid = await report('customer', old);
    await takeDown(rid);
    const r = await replace(old, { site: [{ upload: kept }] });
    assert.equal(r.outcome, 'replaced');
    assert.deepEqual(await held(dropped), { held_by: 0, let_go: true }, 'a dropped photograph stays claimed and served for good');
    assert.deepEqual(await held(kept), { held_by: 1, let_go: false }, 'the kept one is not held by the new row alone');
    assert.equal((await photosOf(old)).filter((x) => x.upload_id !== null).length, 0, 'the old rows still claim an upload');
    assert.deepEqual((await photosOf(r.new_id)).map((x) => x.upload_id), [kept]);
  });

  test('a hidden project that is hired is `edit_hired`, and a hidden project of somebody else is `unknown`', async () => {
    await fresh();
    const old = await refused({ published: true });                                 // 0534: a legacy refusal (published, `rejected`), which a report only HIDES; a cancelled project's hire is the next case
    const rid = await report('customer', old);
    await takeDown(rid);
    assert.equal((await replace(old, { who: 'other' })).outcome, 'unknown');
    await asOwner(null, async () => { await db.query("SELECT set_config('app.role','etl',true)"); await db.query("UPDATE requests SET status = 'inProgress' WHERE id = $1", [old]); });
    assert.equal((await replace(old)).outcome, 'edit_hired');
  });
});

describe('0511 the sweep: no new door writes a project\'s content', () => {
  const ROOT = new URL('../../../', import.meta.url).pathname;
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(`${dir}${e.name}/`)) : [`${dir}${e.name}`]));

  test('DB-EDIT-SWEEP (a): every definer that writes a project\'s CONTENT, or its trades or photographs, is one named here', async () => {
    // Content columns: what the form writes. Lifecycle and server-owned columns are other doors' and are not in this set.
    const writers = (await db.query(
      `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosecdef
          AND (p.prosrc ~* 'INSERT INTO request_trades' OR p.prosrc ~* 'INSERT INTO request_photos'
               OR p.prosrc ~* 'UPDATE requests\\s+SET[^;]*\\m(details|city_id|region_id|district_id|location|location_url|project_type_key|contract_scope|budget_min|budget_max|is_urgent|specs)\\s*=')
        ORDER BY 1`)).rows.map((r) => r.proname);
    assert.deepEqual(writers, ['request_photos_put', 'request_photos_set', 'request_replace'],
      'a definer that writes a project\'s content, trades or photographs is not one this test names: it is a new door, and R6 asks that every one refuse outside a replacement');
  });

  test('DB-EDIT-SWEEP (b): core and the API issue those statements nowhere but request-write.ts\'s D3 and the replacement door; and no source calls request_resubmit or request_edit_tells_applicants', () => {
    const files = [...walk(`${ROOT}backend/core/src/`), ...walk(`${ROOT}backend/api/src/`)].filter((f) => f.endsWith('.ts'));
    const hits = (re) => files.filter((f) => re.test(stripComments(readFileSync(f, 'utf8')))).map((f) => f.slice(ROOT.length));
    assert.deepEqual(hits(/UPDATE\s+requests\s+SET[^`;]*\b(details|city_id|district_id|location_url|project_type_key|contract_scope|budget_min|budget_max|is_urgent|specs)\s*=/i), [],
      'a source updates a project\'s content: nobody edits a project (0511)');
    assert.deepEqual(hits(/INSERT\s+INTO\s+request_trades/i), ['backend/core/src/request-write.ts']);
    assert.deepEqual(hits(/request_photos_(set|put)\s*\(/i), ['backend/core/src/request-write.ts']);
    assert.deepEqual(hits(/INSERT\s+INTO\s+requests\b/i), ['backend/core/src/request-write.ts']);
    assert.deepEqual(hits(/request_resubmit|request_edit_tells_applicants/), [], 'a source calls a function that has no caller since 0511');
    assert.deepEqual(hits(/request_replace\s*\(/), ['backend/core/src/request-write.ts']);
  });
});
