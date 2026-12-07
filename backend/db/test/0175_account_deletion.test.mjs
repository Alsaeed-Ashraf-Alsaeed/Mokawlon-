// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0175_account_deletion.sql` — owner decision AA — as
// replaced by `0210_account_delete_marks_only.sql`: deletion MARKS the account and
// erases or blanks nothing (owner, 17 September 2026).
//
// The shape that matters here is the CONTROL. Every assertion below is "this
// table now holds no row for the deleted person", and a table the fixture never
// filled satisfies that perfectly while proving nothing. So the erased classes
// are driven from a list with their owner column, and the before-count is
// asserted NON-ZERO first: a fixture gap fails loudly and names the table,
// rather than arriving as a satisfying zero.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
});
after(async () => {
  // Every subject is made a moderator (subject() below), and the tests that never delete theirs leave that moderator
  // live. A later file on the same database then has a stranger among its moderators: 0373's deadlock case («every
  // moderator related») was refused `complaint_routed` in a run of 0175 and 0373 alone. This file ends what it made.
  await db?.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone LIKE $1)', [`+96${BLOCK}%`]);
  await db?.end(); await app?.end();
});

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;

/** Each statement in its own SAVEPOINT: without it a refusal aborts the
 *  transaction and every later query fails with 25P02, which reads as "refused"
 *  and would let a real hole pass. Copied from `as-the-app-role.test.mjs`. */
async function asApp(accountId, role, body) {
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role',$2,true)",
                  [accountId, role]);
  const q = async (sql, params) => {
    await app.query('SAVEPOINT s');
    try {
      const out = await app.query(sql, params);
      await app.query('RELEASE SAVEPOINT s');
      return out;
    } catch (e) { await app.query('ROLLBACK TO SAVEPOINT s'); throw e; }
  };
  try { return await body(q); } finally { await app.query('COMMIT'); }
}

/**
 * Deleting one's own account, the way the app now must (owner decision BG, 0224): a code is
 * issued for the account and confirmed in the same step. The app role may no longer call
 * `account_delete` directly, so this is the only path the tests below can take as the app.
 */
async function deleteOwn(q, me) {
  const code = `delete:${me}`;
  const issued = (await q('SELECT outcome FROM account_delete_code_issue(sha256($1::bytea))', [code])).rows[0].outcome;
  const confirmed = (await q('SELECT outcome FROM account_delete_confirm(sha256($1::bytea))', [code])).rows[0].outcome;
  return { issued, confirmed };
}

/** The ETL runs as the owner with `app.role='etl'`, transaction-local. */
const asEtl = async (sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params);
    await db.query('COMMIT');
    return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};

// A per-run block, because a fixed prefix collides with suite rows in the same
// container (`mokawlon-90`, who lost a round to it).
const BLOCK = 5553000 + Math.floor(Math.random() * 900);
let seq = 0;
const phone = () => `+96${BLOCK}${String(seq++).padStart(3, '0')}`;

// THE LINE HAS MOVED TWICE. `ERASED` held twenty-one tables while deletion matched
// the privacy policy; AA (12 Sep) kept the records and erased only the means of
// access; on 17 Sep the owner answered "never delete anything, just mark the
// account as deleted". So every table the fixture fills is KEPT, row for row, and
// a means of access is switched off by its OWN mark instead of being removed.

/** Every table the fixture fills for the person, and the column that makes a row theirs. */
const KEPT = [
  ['listings', 'owner_id'], ['properties', 'owner_id'], ['sponsored_ads', 'publisher_id'],
  ['requests', 'customer_id'], ['notifications', 'account_id'],
  ['blocks', 'blocker_id'], ['saved_requests', 'account_id'], ['ideabooks', 'account_id'],
  ['saved_contractors', 'account_id'], ['saved_listings', 'account_id'],
  ['saved_properties', 'account_id'], ['verification_documents', 'account_id'],
  ['contractor_portfolio', 'account_id'], ['contractor_trades', 'account_id'],
  ['contractor_service_areas', 'account_id'],
  ['nafath_transactions', 'account_id'], ['verification_requests', 'account_id'],
  ['sessions', 'account_id'], ['push_tokens', 'account_id'],
  ['push_quota', 'account_id'], ['moderators', 'account_id'],
];

/** The means of access, each with the column whose NULL means "still works". */
const SWITCHED_OFF = [
  ['sessions', 'account_id', 'revoked_at'], ['push_tokens', 'account_id', 'dead_at'],
  ['moderators', 'account_id', 'revoked_at'],
];

/** The door's CODE, with commentary removed.
 *
 *  `prosrc` keeps every `--` comment between BEGIN and END, so a regex over it
 *  reads prose as code; a comment saying what the door does NOT delete would give
 *  the census a phantom target (`mokawlon-2f`). SQL-as-string is not SQL. */
const code = (src) => src.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

const counts = async (id) => {
  const out = {};
  // Every table in KEPT. When this read one list of two, the other's tables came
  // back `undefined` and the failure blamed the fixture for a row it had created.
  for (const [t, col] of KEPT) {
    out[t] = await one(`SELECT count(*)::int AS v FROM ${t} WHERE ${col} = $1`, [id]);
  }
  return out;
};

/** An account with something in every erased class, plus a kept counterparty. */
async function subject(tag) {
  const me = (await db.query(
    `INSERT INTO accounts (phone, name, email, image_url, about_me)
     VALUES ($1,'مؤسسة الاختبار',$2,'https://x/a.webp','نبذة') RETURNING id`,
    [phone(), `d${tag}@mokawlon.example`])).rows[0].id;
  const other = (await db.query('INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id',
    [phone(), 'الطرف الآخر'])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1),($2)', [me, other]);
  await db.query(`INSERT INTO account_consents (account_id, document, version, accepted_at)
                  VALUES ($1,'privacy','2026-08-29',now())`, [me]);

  // A listing and its first photo in ONE transaction — the floor is deferred.
  await db.query('BEGIN');
  const lst = (await db.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
     VALUES ($1,$2,'شيول للبيع','excavator','sale','sale') RETURNING id`, [me, `l-del-${tag}`])).rows[0].id;
  await db.query(`INSERT INTO listing_images (listing_id, ordinal, url)
                  VALUES ($1,1,'https://x/1.webp')`, [lst]);
  await db.query('COMMIT');

  await db.query('BEGIN');
  const prop = (await db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                             ad_license_number, ad_license_expiry, location)
     VALUES ($1,$2,'فيلا للبيع','villa','sale','sale','7200077','2030-12-31',point(46.7,24.7))
     RETURNING id`, [me, `p-del-${tag}`])).rows[0].id;
  await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
                  ($1,1,'https://x/1.webp'),($1,2,'https://x/2.webp'),($1,3,'https://x/3.webp')`, [prop]);
  await db.query('COMMIT');

  await db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details)
     VALUES ($1,$2,'إعلان مموّل','تفاصيل الإعلان هنا')`, [me, `ad-del-${tag}`]);

  // A request nobody was hired for — this one goes.
  await db.query(`INSERT INTO requests (customer_id, slug, details) VALUES ($1,$2,'تشطيب')`,
    [me, `r-solo-${tag}`]);
  await db.query(`INSERT INTO notifications (account_id, type, title)
                  VALUES ($1,'system','عنوان')`, [me]);
  // A real FCM token is long; the column demands 20-400 characters.
  // Legacy (0294): this row is only ever removed here, never pushed to.
  await db.query(`INSERT INTO push_tokens (account_id, token, platform, legacy)
                  VALUES ($1,$2,'android',true)`, [me, `tok-${tag}-`.padEnd(64, 'x')]);
  await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
                  VALUES ($1, gen_random_uuid(), $2, now() + interval '30 days')`,
    [me, Buffer.from(`s${tag}`.padEnd(32, 'x'))]);
  await db.query(`INSERT INTO saved_requests (account_id, request_id)
                  SELECT $1, id FROM requests WHERE customer_id = $1 LIMIT 1`, [me]);
  await db.query(`INSERT INTO ideabooks (account_id, title) VALUES ($1,'أفكاري')`, [me]);
  await db.query(`INSERT INTO push_quota (account_id, day) VALUES ($1, CURRENT_DATE)`, [me]);
  await db.query(`INSERT INTO verification_requests (account_id, document, document_number)
                  VALUES ($1,'commercialRegistration','1010101010')`, [me]);
  // (account_id, ordinal, object_path) — read from the catalogue, not guessed
  // this time. `object_path` refuses anything shaped like a URI scheme.
  await db.query(`INSERT INTO verification_documents (account_id, ordinal, object_path)
                  VALUES ($1, 1, $2)`, [me, `verification/${me}/cr.jpg`]);
  await db.query('INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)', [me, other]);
  // The shopfront: a portfolio piece, a trade and a service area.
  await db.query(`INSERT INTO contractor_portfolio (account_id, ordinal, image_url)
                  VALUES ($1, 1, 'https://x/folio.webp')`, [me]);
  await db.query(`INSERT INTO contractor_trades (account_id, trade_id, ordinal)
                  SELECT $1, id, 1 FROM trades ORDER BY id LIMIT 1`, [me]);
  await db.query(`INSERT INTO contractor_service_areas (account_id, city_id)
                  SELECT $1, id FROM cities ORDER BY id LIMIT 1`, [me]);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [me]);
  await db.query(`INSERT INTO nafath_transactions (account_id, state, nonce, expires_at)
                  VALUES ($1, $2, $3, now() + interval '1 hour')`,
    [me, `state-${tag}-`.padEnd(24, 'x'), `nonce-${tag}-`.padEnd(24, 'x')]);
  // Contact details on the profile — the finding this test exists for.
  await db.query(`UPDATE contractor_profiles
                     SET contact_phone = $2, whatsapp_phone = $2,
                         website = 'https://example.test', services_freetext = ARRAY['حفر']
                   WHERE account_id = $1`, [me, phone()]);
  await db.query(`INSERT INTO saved_listings (account_id, listing_id)
                  SELECT $1, id FROM listings WHERE owner_id = $1 LIMIT 1`, [me]);
  await db.query(`INSERT INTO saved_properties (account_id, property_id)
                  SELECT $1, id FROM properties WHERE owner_id = $1 LIMIT 1`, [me]);
  // A block must be set BY the blocker through the app role.
  await asApp(me, 'user', (q) =>
    q('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [me, other]));
  // …and one where they are the BLOCKED party, which is someone else's list.
  await asApp(other, 'user', (q) =>
    q('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [other, me]));

  return { me, other };
}

describe('decision AA as answered on 17 September — deleting an account marks it, and keeps everything', () => {
  test('the fixture fills every class the door keeps', async () => {
    // Not a formality. Every later assertion is "now zero", and a class the
    // fixture never filled would satisfy that while measuring nothing.
    const s = await subject('a');
    const before = await counts(s.me);
    const empty = Object.entries(before).filter(([, n]) => n === 0).map(([t]) => t);
    assert.deepEqual(empty, [],
      `the fixture created no row in: ${empty.join(', ')} — their zero after the `
      + 'delete would prove nothing, so the fixture is what needs fixing, not the door');
  });

  test('the door deletes from no table', async () => {
    // prosrc, not the file: the migration headers quote DELETE while explaining
    // what used to happen. The control is that the extractor still sees the door's
    // statements at all, so an empty match cannot be a pattern that stopped working.
    const src = await one("SELECT prosrc AS v FROM pg_proc WHERE proname = 'account_delete'");
    assert.ok(src && src.length > 200, 'the door was not found, so this compares nothing');
    const updates = [...code(src).matchAll(/UPDATE\s+([a-z_]+)/g)].map((m) => m[1]).sort();
    // `applications` since 0428 (NOTIFY-ALL E): the leaver's pending quotes are WITHDRAWN, a mark on the row like the others here.
    // `listing_deals` and `property_deals` since 0435 (NOTIFY-ALL item 12, G2): the open proposals naming the leaver are VOIDED, a mark too.
    // `applications` twice since 0539 (offrw D): the pending quotes on the projects the leaver closes END THEIR LIVE VISIT (`visit_status` to none), a mark on the row like the others here.
    assert.deepEqual(updates, ['accounts', 'applications', 'applications', 'listing_deals', 'moderators', 'property_deals', 'push_tokens', 'requests', 'sessions'],
      'CONTROL: the door\'s statements, written out');
    assert.deepEqual([...code(src).matchAll(/DELETE\s+FROM\s+([a-z_]+)/gi)].map((m) => m[1]), [],
      'the door deletes rows: the owner answered that deletion erases nothing');
  });

  test('every row is kept, and each means of access is switched off by its own mark', async () => {
    const s = await subject('b');
    const before = await counts(s.me);
    const live = async () => Object.fromEntries(await Promise.all(SWITCHED_OFF.map(async ([t, col, mark]) =>
      [t, await one(`SELECT count(*)::int AS v FROM ${t} WHERE ${col} = $1 AND ${mark} IS NULL`, [s.me])])));
    const liveBefore = await live();
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    const after = await counts(s.me);
    for (const [t] of KEPT) {
      assert.ok(before[t] > 0, `fixture gap: no ${t} row existed to keep`);
      assert.equal(after[t], before[t], `${t} lost a row — deletion erases nothing`);
    }
    const liveAfter = await live();
    for (const [t] of SWITCHED_OFF) {
      assert.ok(liveBefore[t] > 0, `fixture gap: no live ${t} row to switch off`);
      assert.equal(liveAfter[t], 0, `${t} still works for the deleted account`);
    }
    assert.equal(await one(
      `SELECT revoked_reason AS v FROM sessions WHERE account_id = $1`, [s.me]), 'deleted');
  });

  test('AND WHAT IS KEPT IS OFF EVERY PUBLIC SURFACE', async () => {
    // The half a row count cannot see, and the reason "keep everything" is safe
    // to build. Without this the test above passes for a system that leaves a
    // deleted person's adverts running on the boards with a contact number on
    // them, which is exactly what keeping them would mean on its own.
    const s = await subject('z');
    // PUT THE FIXTURE ON THE BOARDS FIRST. `subject()` creates everything
    // `pending`, which is right for the erasure tests and useless here: the
    // control below caught it immediately, and without that control this whole
    // test would have passed for a system that hides nothing, because the
    // fixture was never visible to begin with.
    await db.query(`UPDATE listings      SET status='approved', reviewed_at=now()
                     WHERE owner_id = $1`, [s.me]);
    await db.query(`UPDATE properties    SET status='approved', reviewed_at=now()
                     WHERE owner_id = $1`, [s.me]);
    await db.query(`UPDATE sponsored_ads SET status='approved', reviewed_at=now()
                     WHERE publisher_id = $1`, [s.me]);
    await db.query(`UPDATE requests      SET status='open', published_at=now()
                     WHERE customer_id = $1`, [s.me]);
    const live = async () => (await db.query(
      `SELECT (SELECT count(*) FROM listings_live      WHERE owner_id     = $1) AS l,
              (SELECT count(*) FROM properties_live    WHERE owner_id     = $1) AS p,
              (SELECT count(*) FROM sponsored_ads_live WHERE publisher_id = $1) AS a,
              (SELECT count(*) FROM request_board      WHERE customer_id  = $1) AS r`,
      [s.me])).rows[0];
    const before = await live();
    // The control: the fixture reaches these surfaces at all. Without it every
    // assertion below is satisfied by a fixture that was never on a board.
    assert.ok(Number(before.l) + Number(before.p) + Number(before.a) + Number(before.r) > 0,
      'the fixture is on no public surface, so hiding it proves nothing');
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    const after = await live();
    assert.deepEqual(
      { l: Number(after.l), p: Number(after.p), a: Number(after.a), r: Number(after.r) },
      { l: 0, p: 0, a: 0, r: 0 },
      'a deleted account is still on a public surface');
  });

  test('the account row is kept exactly as it was, but for the mark', async () => {
    const s = await subject('c');
    const row = async () => (await db.query(
      `SELECT to_jsonb(a) - 'deleted_at' - 'updated_at' AS v, deleted_at FROM accounts a WHERE id = $1`,
      [s.me])).rows[0];
    const was = await row();
    // CONTROL: there is something to lose — a name, an email, a photo, a slug.
    assert.equal(was.v.name, 'مؤسسة الاختبار');
    assert.ok(was.v.email && was.v.image_url && was.v.about_me && was.v.phone,
      JSON.stringify(was.v));
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    const now = await row();
    assert.ok(now.deleted_at, 'deleted_at is the mark every read filters on');
    assert.deepEqual(now.v, was.v, 'the door changed the account beyond the mark');
  });

  test('a block someone else set against them is not theirs to remove', async () => {
    const s = await subject('d');
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    assert.equal(await one('SELECT count(*)::int AS v FROM blocks WHERE blocked_id = $1', [s.me]), 1,
      'the other person still does not want to be contacted');
  });

  test('a request someone was hired for survives, because it is the contractor\'s history too', async () => {
    const s = await subject('e');
    const req = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,$2,'تشطيب','open',now()) RETURNING id`, [s.me, `r-hired-${'e'}`])).rows[0].id;
    // 0526: the pair `subject()` makes blocks each other, and the gate refuses a new offer between them; this offer is history the loader wrote (a hire under a block, 0261).
    const appn = (await asEtl(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,50000) RETURNING id`,
      [req, s.other])).rows[0].id;
    await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [appn]);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [req]);
    assert.ok(eng, 'control: the approval trigger must have made the engagement');

    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    assert.equal(await one('SELECT count(*)::int AS v FROM requests WHERE id=$1', [req]), 1,
      'a request with a job behind it was erased, taking the engagement with it');
    assert.equal(await one('SELECT count(*)::int AS v FROM engagements WHERE id=$1', [eng]), 1);
  });

  test('the contractor profile is kept whole, and is off the directory', async () => {
    const s = await subject('h');
    // Everything but the stored visibility flag (0214), which the deletion turns off,
    // and `updated_at`, which the row's touch trigger stamps when the flag changes —
    // as it does on an advert whose owner_visible changes.
    const prof = async () => (await db.query(
      `SELECT to_jsonb(c) - 'owner_visible' - 'updated_at' AS v, owner_visible FROM contractor_profiles c
        WHERE account_id = $1`,
      [s.me])).rows[0];
    const before = await prof();
    assert.equal(before.owner_visible, true, 'CONTROL: the profile was visible');
    const was = before.v;
    assert.ok(was.contact_phone, 'control: the fixture must put a number on the profile');
    const listed = () => one('SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1', [s.me]);
    const listedBefore = await listed();
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    const after = await prof();
    assert.deepEqual(after.v, was, 'the door changed the contractor profile');
    assert.equal(after.owner_visible, false, 'the stored flag did not follow the deletion');
    assert.equal(await listed(), 0, 'a deleted contractor is still in the directory');
    assert.equal(listedBefore, 1, 'CONTROL: the fixture was in the directory, so leaving it means something');
  });

  test('a conversation with a deleted person shows them blank, as the blanked row did', async () => {
    const s = await subject('k');
    const [lo, hi] = [s.me, s.other].sort();
    await db.query('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2)', [lo, hi]);
    const names = async () => (await db.query(
      `SELECT CASE WHEN party_low = $1 THEN name_low ELSE name_high END AS name,
              CASE WHEN party_low = $1 THEN image_low ELSE image_high END AS image,
              CASE WHEN party_low = $1 THEN name_high ELSE name_low END AS other
         FROM chat_threads WHERE party_low = $2 AND party_high = $3`, [s.me, lo, hi])).rows[0];
    const was = await names();
    assert.equal(was.name, 'مؤسسة الاختبار', 'control: the name shows before the deletion');
    assert.equal(was.image, 'https://x/a.webp');
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    assert.deepEqual(await names(), { name: '', image: '', other: 'الطرف الآخر' });
  });

  test('a plan that outlived its engagement is not erased with the request', async () => {
    // `mokawlon-e6`. project_plans.engagement_id is SET NULL when an engagement
    // goes, so the plan outlives it and the request reads as unengaged while
    // still holding the money. Two failures came from that one gap: silent
    // erasure of a PAID stage, and — once the plan has stage events, which going
    // through the doors creates — the whole deletion failing on the append-only
    // guard, so the person cannot delete their account at all.
    const s = await subject('i');
    const req = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,'r-orphanplan','تشطيب','open',now()) RETURNING id`, [s.me])).rows[0].id;
    // 0526: as above, a loaded offer under the pair's block.
    const ap = (await asEtl(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,50000) RETURNING id`,
      [req, s.other])).rows[0].id;
    await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [ap]);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [req]);

    // A KEPT schedule, as the doors left it: agreed, its one milestone paid, and the move recorded. The doors
    // are gone with the payment plan (0544, pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove
    // it»), and its rows stay (the owner, 17 Sep: delete = mark only), so they are planted as they stand.
    await db.query(
      `INSERT INTO project_plans (request_id, contractor_id, engagement_id, accepted_by_contractor_at, accepted_total,
                                  total_amount, paid_amount)
       VALUES ($1, $2, $3, now(), 50000, 50000, 50000)`, [req, s.other, eng]);
    const st = (await db.query(
      `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, status)
       VALUES ($1, 1, 'a', 'الأساسات', 50000, 'paid') RETURNING id`, [req])).rows[0].id;
    await db.query(
      `INSERT INTO plan_stage_events (stage_id, ordinal, from_status, to_status, moved_by, actor_id)
       VALUES ($1, 1, 'approved', 'paid', 'customer', $2)`, [st, s.me]);
    // Strand it. No door does this — engagements are cancelled, not deleted —
    // but an ETL load or a repair script can, which is the whole scenario.
    await asEtl('DELETE FROM engagements WHERE id=$1', [eng]);
    assert.equal(await one('SELECT count(*)::int AS v FROM engagements WHERE request_id=$1', [req]), 0);
    assert.equal(await one('SELECT engagement_id IS NULL AS v FROM project_plans WHERE request_id=$1', [req]), true,
      'control: the plan must actually be orphaned, or this tests nothing');
    assert.equal(await one(`SELECT count(*)::int AS v FROM plan_stages WHERE plan_id=$1 AND status='paid'`, [req]), 1,
      'control: there must be a paid stage to lose');

    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    assert.equal(await one('SELECT deleted_at IS NOT NULL AS v FROM accounts WHERE id=$1', [s.me]), true,
      'control: the door must have run — a door that never ran looks like a guard that held');
    assert.equal(await one('SELECT count(*)::int AS v FROM requests WHERE id=$1', [req]), 1);
    assert.equal(await one('SELECT count(*)::int AS v FROM project_plans WHERE request_id=$1', [req]), 1);
    assert.equal(await one(`SELECT count(*)::int AS v FROM plan_stages WHERE plan_id=$1 AND status='paid'`, [req]), 1,
      'a paid milestone was erased with the request');
  });

  test('an account is deleted by the person who owns it, and by nobody else', async () => {
    const s = await subject('f');
    // Two walls since 0224 (owner decision BG). The app role may not call the function at
    // all — only `account_delete_confirm`, with a code, reaches it — ...
    await asApp(s.other, 'user', async (q) => {
      await assert.rejects(() => q('SELECT account_delete($1)', [s.me]),
        (e) => e.code === '42501' && /permission denied for function account_delete/.test(e.message));
    });
    // ... and the function's own rule still holds for whoever CAN reach it: a caller is not
    // the owner of somebody else's account.
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [s.other]);
      await assert.rejects(() => db.query('SELECT account_delete($1)', [s.me]),
        (e) => e.code === '42501' && /deleted by the person who owns it/.test(e.message));
    } finally { await db.query('ROLLBACK'); }
    assert.equal(await one('SELECT deleted_at IS NULL AS v FROM accounts WHERE id=$1', [s.me]), true);
  });

  test('deleting twice is not an error — B6 answers done in one call', async () => {
    const s = await subject('g');
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    const first = await one('SELECT deleted_at AS v FROM accounts WHERE id=$1', [s.me]);
    await asApp(s.me, 'user', (q) => deleteOwn(q, s.me));
    assert.deepEqual(await one('SELECT deleted_at AS v FROM accounts WHERE id=$1', [s.me]), first,
      'a retry after a dropped connection moved the timestamp');
  });
});
