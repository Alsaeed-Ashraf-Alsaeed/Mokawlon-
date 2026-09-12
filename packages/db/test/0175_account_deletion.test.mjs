// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0175_account_deletion.sql` — owner decision AA.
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

const OWNER_URL = process.env.DATABASE_URL
  || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon';
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
});
after(async () => { await db?.end(); await app?.end(); });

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

/** Every class the door erases, and the column that makes a row "theirs". */
// THESE TWO LISTS USED TO BE ONE, AND THE OWNER MOVED THE LINE.
//
// `ERASED` held twenty-one tables, because deletion matched the published
// privacy policy: the profile, the goods, the requests, the notifications, the
// tokens and the block list all came off the platform. On 12 September the owner
// answered AA the other way — keep every record and rewrite the policy — so most
// of that list is now `KEPT`.
//
// What remains erased is not a shortened version of the same idea. It is a
// different one: a session, a push token and an enrolled authenticator secret
// are means of ACCESS rather than records of anything, and keeping one for an
// account that cannot sign in to revoke it is a security question, not a privacy
// one. `moderators` is the sharpest case — the row holds `totp_secret_enc`.
const ERASED = [
  ['sessions', 'account_id'], ['push_tokens', 'account_id'],
  ['push_quota', 'account_id'], ['moderators', 'account_id'],
];

// Kept, and each one has a surface that must nonetheless be clear — which is the
// half a row count cannot see, and is asserted separately below.
const KEPT = [
  ['listings', 'owner_id'], ['properties', 'owner_id'], ['sponsored_ads', 'publisher_id'],
  ['requests', 'customer_id'], ['notifications', 'account_id'],
  ['blocks', 'blocker_id'], ['saved_requests', 'account_id'], ['ideabooks', 'account_id'],
  ['saved_contractors', 'account_id'], ['saved_listings', 'account_id'],
  ['saved_properties', 'account_id'], ['verification_documents', 'account_id'],
  ['contractor_portfolio', 'account_id'], ['contractor_trades', 'account_id'],
  ['contractor_service_areas', 'account_id'],
  ['nafath_transactions', 'account_id'], ['verification_requests', 'account_id'],
];

/** The door's CODE, with commentary removed.
 *
 *  `prosrc` correctly avoids the migration header — that is why both censuses
 *  read the catalogue rather than the file — but it keeps every `--` comment
 *  BETWEEN BEGIN and END. So a regex over it reads prose as code, and this
 *  function's style invites exactly the prose that would break it: it explains
 *  what it does NOT delete and why. A comment reading "deliberately not DELETE
 *  FROM engagements here" would give the census a phantom target and red naming
 *  a table nobody deletes — and the two obvious ways to make that pass are
 *  asserting an emptiness nothing causes, or deleting the comment (`mokawlon-2f`).
 *
 *  Every instrument that reads SQL as a string inherits this: SQL-as-string is
 *  not SQL. Four different shapes of it turned up tonight. */
const code = (src) => src.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** Every column the door empties on `contractor_profiles`. Hand-written, like
 *  ERASED: it states what MUST be scrubbed, and the census below refuses a list
 *  that has fallen behind the door (`mokawlon-2f`, who found the door nulling
 *  ten columns while the test asserted three). */
const SCRUBBED = [
  'contact_phone', 'whatsapp_phone', 'website', 'hourly_rate_minor', 'hourly_rate_text',
  'travel_radius_km', 'team_size', 'founded_year', 'min_project_value', 'max_project_value',
];

const counts = async (id) => {
  const out = {};
  // BOTH LISTS. It read only `ERASED`, and when `KEPT` appeared the kept tables
  // came back `undefined` — so `before[t] > 0` was false and the failure read
  // "fixture gap: no listings row existed", pointing at the fixture, which
  // creates one. A count that silently returns undefined for a table nobody
  // added to its loop is the same shape as every other narrowed instrument here.
  for (const [t, col] of [...ERASED, ...KEPT]) {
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
     VALUES ($1,$2,'فيلا للبيع','villa','sale','sale','7200077','2027-01-01',point(46.7,24.7))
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
  await db.query(`INSERT INTO push_tokens (account_id, token, platform)
                  VALUES ($1,$2,'android')`, [me, `tok-${tag}-`.padEnd(64, 'x')]);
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

describe('decision AA — deleting an account is a soft delete that honours the policy', () => {
  test('the fixture fills every class the door erases', async () => {
    // Not a formality. Every later assertion is "now zero", and a class the
    // fixture never filled would satisfy that while measuring nothing.
    const s = await subject('a');
    const before = await counts(s.me);
    const empty = Object.entries(before).filter(([, n]) => n === 0).map(([t]) => t);
    assert.deepEqual(empty, [],
      `the fixture created no row in: ${empty.join(', ')} — their zero after the `
      + 'delete would prove nothing, so the fixture is what needs fixing, not the door');
  });

  test('the list above names every table the door deletes from', async () => {
    // `mokawlon-2f`, who found four missing: the list was built by walking the
    // POLICY's language ("saved lists and ideabooks") while the door was built
    // from judgement, so three saved_* tables and verification_documents fell
    // out of the prose and stayed in the code. Hand-writing the list is right —
    // deriving it from the door would make the pair unfalsifiable — but this
    // refuses a list that has fallen BEHIND the door, which is a different
    // thing and makes the next gap impossible rather than findable.
    //
    // prosrc, not the file: the migration's header quotes `DELETE FROM accounts`
    // while explaining why a hard delete is impossible, and a file-level regex
    // reports that comment as a seventeenth target.
    const src = await one("SELECT prosrc AS v FROM pg_proc WHERE proname = 'account_delete'");
    assert.ok(src && src.length > 200, 'the door was not found, so this compares nothing');
    const inDoor = [...new Set([...code(src).matchAll(/DELETE FROM ([a-z_]+)/g)].map((m) => m[1]))].sort();
    const inList = [...new Set(ERASED.map(([t]) => t))].sort();
    assert.ok(inDoor.length > 0, 'no DELETE found in the door — the pattern has stopped matching');
    assert.deepEqual(inDoor, inList,
      `the door and the list disagree.\n  door not list: ${inDoor.filter((t) => !inList.includes(t))}`
      + `\n  list not door: ${inList.filter((t) => !inDoor.includes(t))}`);
  });

  test('a means of access is removed, and a record is not', async () => {
    // The inversion of what this test used to assert. It was "what the policy
    // says is removed, is removed" — and the owner chose to keep it all and
    // rewrite the policy instead, so the same fixture now proves the opposite
    // for seventeen of the twenty-one tables. Left as one test with two lists so
    // the line between them is visible in one place rather than inferred.
    const s = await subject('b');
    const before = await counts(s.me);
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    const after = await counts(s.me);
    for (const [t] of ERASED) {
      assert.ok(before[t] > 0, `fixture gap: no ${t} row existed to erase`);
      assert.equal(after[t], 0, `${t} still holds a row for the deleted account`);
    }
    for (const [t] of KEPT) {
      assert.ok(before[t] > 0, `fixture gap: no ${t} row existed to keep`);
      assert.equal(after[t], before[t],
        `${t} lost a row — the owner's answer is that deletion keeps every record`);
    }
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
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    const after = await live();
    assert.deepEqual(
      { l: Number(after.l), p: Number(after.p), a: Number(after.a), r: Number(after.r) },
      { l: 0, p: 0, a: 0, r: 0 },
      'a deleted account is still on a public surface');
  });

  test('the row survives, scrubbed, and the number is deliberately kept', async () => {
    const s = await subject('c');
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    const row = (await db.query(
      `SELECT name, email, image_url, about_me, slug, deleted_at, phone
         FROM accounts WHERE id = $1`, [s.me])).rows[0];
    assert.ok(row, 'the row itself must survive — other people join to it');
    assert.equal(row.name, '');
    assert.equal(row.email, null);
    assert.equal(row.image_url, '');
    assert.equal(row.about_me, '');
    assert.equal(row.slug, null);
    assert.ok(row.deleted_at, 'deleted_at is what every read filters on');
    // AA's unanswered second half. Kept is the standing behaviour: it is what
    // stops the same number signing up again. If that answer changes, this line
    // is the decision record, not an implementation detail.
    assert.ok(row.phone, 'the number is retained until the owner answers otherwise');
  });

  test('a block someone else set against them is not theirs to remove', async () => {
    const s = await subject('d');
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    assert.equal(await one('SELECT count(*)::int AS v FROM blocks WHERE blocked_id = $1', [s.me]), 1,
      'the other person still does not want to be contacted');
  });

  test('a request someone was hired for survives, because it is the contractor\'s history too', async () => {
    const s = await subject('e');
    const req = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,$2,'تشطيب','open',now()) RETURNING id`, [s.me, `r-hired-${'e'}`])).rows[0].id;
    const appn = (await db.query(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,50000) RETURNING id`,
      [req, s.other])).rows[0].id;
    await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [appn]);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [req]);
    assert.ok(eng, 'control: the approval trigger must have made the engagement');

    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    assert.equal(await one('SELECT count(*)::int AS v FROM requests WHERE id=$1', [req]), 1,
      'a request with a job behind it was erased, taking the engagement with it');
    assert.equal(await one('SELECT count(*)::int AS v FROM engagements WHERE id=$1', [eng]), 1);
  });

  test('the scrub list above names every column the door empties', async () => {
    // Same instrument as the erasure census, pointed at the second list. Pins
    // the scrub's BREADTH, where the behavioural test pins only that it happens.
    const src = await one("SELECT prosrc AS v FROM pg_proc WHERE proname = 'account_delete'");
    assert.ok(src && src.length > 200, 'the door was not found, so this compares nothing');
    const body = code(src).slice(code(src).indexOf('UPDATE contractor_profiles'));
    const end = body.indexOf('WHERE account_id = p_account');
    assert.ok(end > 0, 'the profile UPDATE was not found — the pattern has stopped matching');
    // NOT anchored to the line start: the first assignment shares its line with
    // `SET`, so `^\s*([a-z_]+)` matches SET and silently drops one column. That
    // is how this guard first fired — on its own extractor rather than on the
    // door, which is the cheapest possible way to learn it. The segment is
    // already bounded by the UPDATE and its WHERE, so an unanchored match cannot
    // reach beyond the statement.
    const nulled = [...new Set([...body.slice(0, end).matchAll(/([a-z_]+)\s*=\s*NULL\b/g)]
      .map((m) => m[1]))].sort();
    assert.ok(nulled.length > 0, 'no NULLed column found — the pattern has stopped matching');
    assert.deepEqual(nulled, [...SCRUBBED].sort(),
      `the door and the scrub list disagree.\n  door not list: ${nulled.filter((c) => !SCRUBBED.includes(c))}`
      + `\n  list not door: ${SCRUBBED.filter((c) => !nulled.includes(c))}`);
  });

  test('the contractor profile keeps no reachable contact details', async () => {
    // `mokawlon-3a`: the row survived a deletion with contact_phone, website and
    // services_freetext intact — a deleted contractor still reachable by phone.
    // SCRUBBED rather than deleted: five tables cascade off this row, and two of
    // them (jobs done, criteria averages) are not the person's alone.
    const s = await subject('h');
    const before = await one(
      'SELECT contact_phone AS v FROM contractor_profiles WHERE account_id = $1', [s.me]);
    assert.ok(before, 'control: the fixture must put a number on the profile');
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    const row = (await db.query(
      `SELECT ${SCRUBBED.join(', ')}, services_freetext, is_available
         FROM contractor_profiles WHERE account_id = $1`, [s.me])).rows[0];
    assert.ok(row, 'the row itself stays — jobs done and criteria averages hang off it');
    assert.equal(row.contact_phone, null, 'a deleted contractor is still reachable by phone');
    for (const col of SCRUBBED) {
      assert.equal(row[col], null, `${col} survived the scrub`);
    }
    assert.deepEqual(row.services_freetext, []);
    assert.equal(row.is_available, false);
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
    const ap = (await db.query(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,50000) RETURNING id`,
      [req, s.other])).rows[0].id;
    await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [ap]);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [req]);

    await asApp(s.me, 'user', async (q) => {
      await q('SELECT plan_open($1)', [req]);
      await q('SELECT plan_save_structure($1,$2::jsonb)',
        [req, JSON.stringify([{ id: 'a', title: 'الأساسات', amount: 50000 }])]);
    });
    const st = await one('SELECT id AS v FROM plan_stages WHERE plan_id=$1', [req]);
    await asApp(s.other, 'user', async (q) => {
      await q('SELECT plan_accept($1,(SELECT structure_version FROM project_plans WHERE request_id=$1))', [req]);
      await q(`SELECT plan_stage_move($1,'inProgress')`, [st]);
      await q(`SELECT plan_stage_move($1,'submitted')`, [st]);
    });
    await asApp(s.me, 'user', async (q) => {
      await q(`SELECT plan_stage_move($1,'approved')`, [st]);
      await q(`SELECT plan_stage_move($1,'paid')`, [st]);
    });
    // Strand it. No door does this — engagements are cancelled, not deleted —
    // but an ETL load or a repair script can, which is the whole scenario.
    await asEtl('DELETE FROM engagements WHERE id=$1', [eng]);
    assert.equal(await one('SELECT count(*)::int AS v FROM engagements WHERE request_id=$1', [req]), 0);
    assert.equal(await one('SELECT engagement_id IS NULL AS v FROM project_plans WHERE request_id=$1', [req]), true,
      'control: the plan must actually be orphaned, or this tests nothing');
    assert.equal(await one(`SELECT count(*)::int AS v FROM plan_stages WHERE plan_id=$1 AND status='paid'`, [req]), 1,
      'control: there must be a paid stage to lose');

    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    assert.equal(await one('SELECT deleted_at IS NOT NULL AS v FROM accounts WHERE id=$1', [s.me]), true,
      'control: the door must have run — a door that never ran looks like a guard that held');
    assert.equal(await one('SELECT count(*)::int AS v FROM requests WHERE id=$1', [req]), 1);
    assert.equal(await one('SELECT count(*)::int AS v FROM project_plans WHERE request_id=$1', [req]), 1);
    assert.equal(await one(`SELECT count(*)::int AS v FROM plan_stages WHERE plan_id=$1 AND status='paid'`, [req]), 1,
      'a paid milestone was erased with the request');
  });

  test('an account is deleted by the person who owns it, and by nobody else', async () => {
    const s = await subject('f');
    await asApp(s.other, 'user', async (q) => {
      await assert.rejects(() => q('SELECT account_delete($1)', [s.me]),
        (e) => e.code === '42501' && /deleted by the person who owns it/.test(e.message));
    });
    assert.equal(await one('SELECT deleted_at IS NULL AS v FROM accounts WHERE id=$1', [s.me]), true);
  });

  test('deleting twice is not an error — B6 answers done in one call', async () => {
    const s = await subject('g');
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    const first = await one('SELECT deleted_at AS v FROM accounts WHERE id=$1', [s.me]);
    await asApp(s.me, 'user', (q) => q('SELECT account_delete($1)', [s.me]));
    assert.deepEqual(await one('SELECT deleted_at AS v FROM accounts WHERE id=$1', [s.me]), first,
      'a retry after a dropped connection moved the timestamp');
  });
});
