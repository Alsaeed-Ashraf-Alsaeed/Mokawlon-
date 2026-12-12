// منصة مقاولون — 0577 (legal issue 28-a, batch A): a person takes a copy of their own data, and every data request is recorded.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The data law: a person may take a copy of their personal data; the controller keeps a record of the requests. The owner,
// 12 Dec 2026, first-hand: «28 -a». This file holds the database's half:
//   * who may: the signed-in person, for themselves; a guest and a deleted account are refused; only the app may call it;
//     nobody but the owner role reads the record;
//   * WHAT IS IN, and above all what is NOT: two accounts fill the same tables, each with its own marker, and the copy of
//     one carries every one of its own markers and NONE of the other's — their messages, their phone, who reported or
//     blocked or saved the person, who complained (the complained-against get the case's number, status and dates only);
//   * the record: one `copy` row per copy, one `account_delete` row when a deletion lands through its door, none in ETL mode;
//   * once per ten minutes, and two at once make one copy (the account row's lock);
//   * EVERY foreign key to `accounts` and `contractor_profiles` is held to a decision: read by the copy, or left out with
//     its reason. A new table that points at an account fails here until someone decides.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const role = (r) => OWNER_URL.replace('mokawlon_owner', r);
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552185771', THEM = '+966552185772', GONE = '+966552185773', MY_OLD = '+966552185774';
const PHONES = [ME, THEM, GONE, MY_OLD, '+966552185775', '+966552185776'];
const MINE = 'MINE0577', THEIRS = 'THEIRS0577';

let db, app, app2, me, them, gone;

/** One statement as the app, signed in as `who` (or a guest), in its own transaction. */
async function asApp(who, sql, params = [], c = app) {
  await c.query('BEGIN');
  try {
    await c.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
    if (who) await c.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await c.query(sql, params);
    await c.query('COMMIT');
    return r.rows[0];
  } catch (e) { await c.query('ROLLBACK'); throw e; }
}
const copyOf = (who) => asApp(who, 'SELECT account_data_copy() AS r').then((x) => x.r);
const requests = async (who) => (await db.query(
  'SELECT kind FROM data_requests WHERE account_id = $1 ORDER BY requested_at, id', [who])).rows.map((r) => r.kind);
/** Lets a test take another copy at once: the ten-minute rule reads only the record. */
const forget = (who) => db.query('DELETE FROM data_requests WHERE account_id = $1', [who]);

async function cleanup() {
  // As the loader: the register, the messages and the append-only tables refuse a deletion from anyone else.
  await asEtl(async () => {
    const ids = (await db.query('SELECT id FROM accounts WHERE phone = ANY($1) OR previous_phone = ANY($1)', [PHONES])).rows.map((r) => r.id);
    await db.query('DELETE FROM data_requests WHERE account_id = ANY($1)', [ids]);
    await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_id = ANY($2)', [PHONES, ids]);
    await db.query('DELETE FROM accounts WHERE id = ANY($1)', [ids]);
  });
}

/** Everything one account holds, each with its marker, written in ETL mode as the loader writes history. */
async function fill(who, other, mark, phone) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    const q = (sql, p) => db.query(sql, p);
    await q(`INSERT INTO account_identity (account_id, national_id_hmac, full_name_ar, provider)
             VALUES ($1, sha256(convert_to($2, 'UTF8')), $3, 'nafath')`, [who, mark, `اسم ${mark}`]);
    const { rows: [p] } = await q(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, is_active)
             VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', false) RETURNING id`, [who, `p-${mark.toLowerCase()}`, `عقار ${mark}`]);
    for (const i of [1, 2, 3]) {
      await q('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [p.id, i, `https://files.example/${mark}/${i}.jpg`]);
    }
    const { rows: [g] } = await q(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, is_active)
             VALUES ($1, $2, $3, 'cement', 'sale', 'sale', false) RETURNING id`, [who, `g-${mark.toLowerCase()}`, `سلعة ${mark}`]);
    await q('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)', [g.id, `https://files.example/${mark}/g.jpg`]);
    await q(`INSERT INTO requests (customer_id, slug, details) VALUES ($1, $2, $3)`, [who, `r-${mark.toLowerCase()}`, `مشروع ${mark}`]);
    await q(`INSERT INTO sponsored_ads (publisher_id, slug, title) VALUES ($1, $2, $3)`, [who, `a-${mark.toLowerCase()}`, `إعلان ${mark}`]);
    await q(`INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'system', $2, 'x')`, [who, `إشعار ${mark}`]);
    await q(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at, ip, user_agent)
             VALUES ($1, gen_random_uuid(), sha256(convert_to($2, 'UTF8')), now() + interval '1 day', '10.5.77.1', $3)`,
            [who, mark, `device ${mark}`]);
    // Each reports, blocks and saves the other: only the person's own side may reach their copy.
    await q(`INSERT INTO reports (reporter_id, reported_id, kind, reason, details) VALUES ($1, $2, 'profile', 'spam', $3)`,
            [who, other, `بلاغ ${mark}`]);
    await q("INSERT INTO blocks (blocker_id, blocked_id, via_kind, via_title) VALUES ($1, $2, 'property', $3)", [who, other, `حظر ${mark}`]);
    await q('INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1, $2)', [who, other]);
    await q(`INSERT INTO reviews (subject_id, rater_id, legacy, rate, body) VALUES ($1, $2, true, 4, $3)`, [other, who, `تقييم ${mark}`]);
    // A complaint filed with the person's number against the other: the complainant's copy has it all, the other's copy
    // the case's number, status and dates only.
    await q(`INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, against_id, category, subject,
                                     details, due_at, source_digest)
             VALUES (2026, (900000 + floor(random() * 90000))::int, $1, $2, $3, 'other', $4, $5, now() + interval '5 days',
                     sha256(convert_to($6, 'UTF8')))`,
            [`مشتكٍ ${mark}`, phone, other, `موضوع ${mark}`, `تفاصيل ${mark}`, mark]);
    await q('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

/** Runs `fn` as the loader, in ETL mode, in one transaction. */
async function asEtl(fn) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await fn();
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: role('mokawlon_app') });
  app2 = new pg.Client({ connectionString: role('mokawlon_app') });
  await db.connect(); await app.connect(); await app2.connect();
  await cleanup();
  const acct = async (phone, name, extra = '') => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary${extra ? ', previous_phone, phone_changed_at' : ''})
     VALUES ($1, $2, true${extra ? ', $3, now()' : ''}) RETURNING id`, extra ? [phone, name, extra] : [phone, name])).rows[0].id;
  me = await acct(ME, `أنا ${MINE}`, MY_OLD);
  // The number left, as 0578's change records it: complaints filed with it while it was mine are mine.
  await db.query("INSERT INTO account_phones (phone, account_id, held_until) VALUES ($1, $2, now() + interval '1 hour')", [MY_OLD, me]);
  them = await acct(THEM, `هم ${THEIRS}`);
  gone = await acct(GONE, 'سيُحذف');
  await fill(me, them, MINE, ME);
  await fill(them, me, THEIRS, THEM);
  // A conversation between the two, a message from each.
  const [low, high] = [me, them].sort();
  await asEtl(async () => {
    const { rows: [c] } = await db.query('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [low, high]);
    await db.query('INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, $3), ($1, $4, $5)',
      [c.id, me, `رسالة ${MINE}`, them, `رسالة ${THEIRS}`]);
  });
});
after(async () => {
  await cleanup().catch(() => {});
  await db?.end(); await app?.end(); await app2?.end();
});

describe('0577 a copy of my own data', () => {
  test('the migration is found by name, and its table is the owner role\'s alone', async () => {
    assert.ok(readdirSync(MIGRATIONS).includes('0577_a_person_takes_a_copy_of_their_own_data.sql'));
    for (const r of ['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker']) {
      for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        assert.equal((await db.query('SELECT has_table_privilege($1, $2, $3) AS v', [r, 'data_requests', priv])).rows[0].v, false,
          `${r} may ${priv} data_requests`);
      }
    }
    assert.equal((await db.query("SELECT relrowsecurity AS v FROM pg_class WHERE oid = 'data_requests'::regclass")).rows[0].v, true);
    const may = async (r) => (await db.query("SELECT has_function_privilege($1, 'account_data_copy()', 'EXECUTE') AS v", [r])).rows[0].v;
    assert.deepEqual([await may('mokawlon_app'), await may('mokawlon_worker'), await may('mokawlon_ro')], [true, false, false]);
  });

  test('a guest and a deleted account are refused, and nothing is recorded', async () => {
    await assert.rejects(() => copyOf(null), (e) => e.code === '42501');
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    await assert.rejects(() => copyOf(gone), (e) => e.code === '42501');
    assert.deepEqual((await requests(gone)).filter((k) => k === 'copy'), []);
  });

  test('my copy carries every one of my markers and none of theirs', async () => {
    await forget(me);
    const r = await copyOf(me);
    assert.equal(r.outcome, 'ok');
    const text = JSON.stringify(r.copy);
    for (const what of ['عقار', 'سلعة', 'مشروع', 'إعلان', 'إشعار', 'بلاغ', 'حظر', 'تقييم', 'رسالة', 'موضوع', 'تفاصيل', 'مشتكٍ', 'اسم']) {
      assert.ok(text.includes(`${what} ${MINE}`), `my «${what}» is missing from my copy`);
    }
    assert.ok(text.includes(`device ${MINE}`), 'my sign-in device is missing');
    // Two things of theirs are mine to see, and only these: their public name where they are the other side, and the
    // review they wrote about me (it is on my public profile anyway). Nothing else of theirs may reach my copy.
    const scrubbed = text.split(`هم ${THEIRS}`).join('').split(`تقييم ${THEIRS}`).join('');
    assert.equal(scrubbed.includes(THEIRS), false, `something of theirs reached my copy: ${scrubbed.match(/.{0,80}THEIRS0577.{0,20}/u)?.[0]}`);
    assert.equal(text.includes(THEM), false, 'their phone number reached my copy');
    // Secrets: no hash, no token, no sealed number.
    assert.equal(/\\\\x[0-9a-f]{16}/.test(text), false, 'a bytea reached the copy');
    assert.equal(r.copy.identity.national_id, 'محفوظ مشفّرًا');
    assert.equal(r.copy.account.phone, ME);
    assert.equal(r.copy.account.previous_phone, MY_OLD);
  });

  test('the other side of each thing is named by their public name only, and their messages are not mine', async () => {
    await forget(me);
    const { copy } = await copyOf(me);
    assert.deepEqual(copy.conversations.map((c) => c.with_whom), [`هم ${THEIRS}`]);
    assert.deepEqual(copy.messages_sent.map((m) => m.text), [`رسالة ${MINE}`]);
    assert.deepEqual(copy.blocked.map((b) => b.whom), [`هم ${THEIRS}`]);
    assert.deepEqual(copy.saved.contractors.map((s) => s.name), [`هم ${THEIRS}`]);
    assert.deepEqual(copy.reports_filed.map((x) => x.details), [`بلاغ ${MINE}`]);
    assert.deepEqual(copy.reviews_written.map((x) => [x.of_whom, x.body]), [[`هم ${THEIRS}`, `تقييم ${MINE}`]]);
    assert.deepEqual(copy.reviews_received.map((x) => [x.by_whom, x.body]), [[`هم ${THEIRS}`, `تقييم ${THEIRS}`]]);
  });

  test('a complaint I filed is mine in full; one against me is its number, status and dates only', async () => {
    await forget(me);
    const { copy } = await copyOf(me);
    assert.equal(copy.complaints_filed.length, 1);
    assert.equal(copy.complaints_filed[0].details, `تفاصيل ${MINE}`);
    assert.equal(copy.complaints_filed[0].phone_given, ME);
    assert.equal(copy.complaints_about_me.length, 1);
    assert.deepEqual(Object.keys(copy.complaints_about_me[0]).sort(), ['case_number', 'closed_at', 'registered_at', 'status']);
  });

  test('a complaint filed with my earlier number is mine too', async () => {
    await asEtl(() => db.query(`INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject,
                                                       details, due_at, source_digest)
                    VALUES (2026, 990577, 'قديم', $1, 'other', 'برقمي القديم', $2, now() + interval '5 days', sha256('0577old'))`,
                   [MY_OLD, `قديم ${MINE}`]));
    await forget(me);
    const { copy } = await copyOf(me);
    assert.ok(copy.complaints_filed.some((c) => c.details === `قديم ${MINE}`));
    assert.deepEqual(copy.account.earlier_phones.map((x) => x.phone), [MY_OLD]);
  });

  test('every copy is recorded, and a second within ten minutes is too_soon and records nothing', async () => {
    await forget(me);
    assert.equal((await copyOf(me)).outcome, 'ok');
    assert.deepEqual(await requests(me), ['copy']);
    const again = await copyOf(me);
    assert.equal(again.outcome, 'too_soon');
    assert.ok(again.retry_after_seconds >= 1 && again.retry_after_seconds <= 600, String(again.retry_after_seconds));
    assert.equal(again.copy, undefined);
    assert.deepEqual(await requests(me), ['copy']);
    // My own record is in my next copy.
    await db.query("UPDATE data_requests SET requested_at = now() - interval '11 minutes', completed_at = now() - interval '11 minutes' WHERE account_id = $1", [me]);
    const later = await copyOf(me);
    assert.equal(later.outcome, 'ok');
    assert.deepEqual(later.copy.data_requests.map((d) => d.kind), ['copy', 'copy']);
  });

  test('two at once make one copy: the second waits for the first and answers too_soon', async () => {
    await forget(me);
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [me]);
    const first = (await app.query('SELECT account_data_copy() AS r')).rows[0].r;
    const second = asApp(me, 'SELECT account_data_copy() AS r', [], app2).then((x) => x.r);
    await new Promise((r) => setTimeout(r, 300));
    await app.query('COMMIT');
    assert.equal(first.outcome, 'ok');
    assert.equal((await second).outcome, 'too_soon');
    assert.deepEqual(await requests(me), ['copy']);
  });

  test('a deletion that lands through its door is recorded; one written in ETL mode is not', async () => {
    const x = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552185775', 'حذف', true) RETURNING id`)).rows[0].id;
    try {
      await asApp(x, "SELECT * FROM account_delete_code_issue(sha256('0577'))");
      const done = await asApp(x, "SELECT * FROM account_delete_confirm(sha256('0577'))");
      assert.equal(done.outcome, 'deleted');
      assert.deepEqual(await requests(x), ['account_delete']);
      // The same deletion written by the loader is history, not a request.
      const y = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552185776', 'تاريخ', true) RETURNING id`)).rows[0].id;
      await db.query('BEGIN');
      await db.query("SELECT set_config('app.role', 'etl', true)");
      await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [y]);
      await db.query('COMMIT');
      assert.deepEqual(await requests(y), []);
      await db.query('DELETE FROM accounts WHERE id = $1', [y]);
    } finally {
      await db.query('DELETE FROM data_requests WHERE account_id = $1', [x]);
      await db.query("DELETE FROM rate_limits WHERE scope = 'account_delete_code' AND key = $1", [x]);
      await db.query('DELETE FROM accounts WHERE id = $1', [x]);
    }
  });
});

describe('0577 every link to an account is a decision', () => {
  // Read by the copy (each is a FROM in its body, checked below).
  const COPIED = [
    'account_consents.account_id', 'account_identity.account_id', 'account_phones.account_id', 'account_moderation.account_id', 'account_ratings.account_id',
    'applications.contractor_id', 'blocks.blocker_id', 'complaints.against_id', 'contractor_comments_legacy.account_id',
    'contractor_criteria_avg.account_id', 'contractor_jobs_done.account_id', 'contractor_legacy_assessments.account_id',
    'contractor_portfolio.account_id', 'contractor_profiles.account_id', 'contractor_service_areas.account_id',
    'contractor_trades.account_id', 'conversations.party_high', 'conversations.party_low', 'data_requests.account_id',
    'engagements.cancelled_by', 'engagements.contractor_id', 'engagements.customer_id', 'ideabooks.account_id',
    'listing_deals.owner_id', 'listing_deals.taker_id', 'listings.owner_id', 'messages.sender_id',
    'nafath_transactions.account_id', 'negotiation_rounds.by_id', 'notifications.account_id', 'properties.owner_id',
    'property_deals.owner_id', 'property_deals.taker_id', 'push_tokens.account_id', 'rega_checks.account_id',
    'reports.reporter_id', 'request_invitations.contractor_id', 'requests.customer_id', 'reviews.rater_id', 'reviews.subject_id',
    'saved_contractors.account_id', 'saved_listings.account_id', 'saved_properties.account_id', 'saved_requests.account_id',
    'sessions.account_id', 'sponsored_ads.publisher_id', 'verification_documents.account_id',
    'verification_requests.account_id',
  ];
  // Left out, each with why.
  const MODERATOR = 'a moderator or the owner acting: a moderator is never named to a user';
  const LEFT_OUT = {
    'account_delete_codes.account_id': 'a deletion code\'s hash: a secret',
    'account_moderation.by_id': MODERATOR,
    'accounts.suspended_by': MODERATOR,
    'advert_contacts.owner_id': 'who opened a chat about an advert: the chat is in, by the other side\'s public name',
    'advert_contacts.other_id': 'the same, from the other side',
    'app_config.updated_by': MODERATOR, 'app_version.updated_by': MODERATOR,
    'applications.visit_proposed_by': 'who proposed a visit: the offer\'s visit fields are in',
    'authority_requests.account_id': 'an authority\'s inquiry: the owner decides whether the person is told (0560)',
    'blocks.blocked_id': 'who blocked the person: the blocker\'s, never told (17 Nov)',
    'complaint_timeline.by_id': MODERATOR, 'complaints.resolved_by': MODERATOR,
    'contact_proofs.account_id': 'a pending contact-number code\'s hash: a secret',
    'contractor_jobs_done.recorded_by': 'who recorded a job: the job is in',
    'conversations.last_message_sender': 'the messages the person sent are in',
    'engagement_parties.account_id': 'an index of the hires, which are in',
    'engagement_parties.counterparty_id': 'the same index, from the other side',
    'idea_save_notices.account_id': 'a once-only marker for a notice',
    'ideabook_items.contractor_id': 'another person\'s idea book that saved the contractor\'s photo',
    'listing_reviews.deleted_by': MODERATOR, 'property_reviews.deleted_by': MODERATOR, 'reviews.deleted_by': MODERATOR,
    'listings.reviewed_by': MODERATOR, 'properties.reviewed_by': MODERATOR, 'requests.reviewed_by': MODERATOR,
    'sponsored_ads.reviewed_by': MODERATOR, 'verification_requests.decided_by': MODERATOR,
    'moderators.account_id': 'the staff list, with a two-factor secret: not a user\'s record',
    'moderators.added_by': MODERATOR,
    'notifications.actor_id': 'who acted: named in the notice\'s own text, which is in',
    'phone_change_codes.account_id': 'a pending number change\'s two code hashes: secrets, and five minutes long (0578)',
    'otp_requests.verified_account': 'a sign-in code\'s record: its hash, deleted after 90 days (0540)',
    // The retired payment plan (0544): its rows are the owner's alone, and no function body names its tables (0544's test).
    'plan_stage_events.actor_id': 'a step of the retired payment plan (0544): the owner\'s alone; the hire\'s terms are in',
    'plan_stage_photos.added_by': 'a photo of the retired payment plan (0544): the same',
    'project_plans.contractor_id': 'the retired payment plan (0544): the same',
    'push_quota.account_id': 'a daily counter of pushes sent',
    'reports.reported_id': 'who reported the person: the reporter\'s, never told',
    'reports.resolved_by': MODERATOR,
    'save_notices.account_id': 'a once-only marker for a notice',
    'uploads.account_id': 'the record of a file sent up: each photo is in the copy where it is used',
    'saved_contractors.contractor_id': 'who saved the contractor: the saver\'s',
    'verification_document_views.account_id': 'the moderators\' access record (owner, 12 Dec 2026: 30-b)',
    'verification_document_views.viewed_by': MODERATOR,
  };

  test('every foreign key to accounts and contractor_profiles is read by the copy or left out with its reason', async () => {
    const { rows } = await db.query(`
      SELECT c.conrelid::regclass::text || '.' || a.attname AS k
        FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.contype = 'f' AND c.confrelid IN ('accounts'::regclass, 'contractor_profiles'::regclass)
         AND c.conrelid::regclass::text NOT IN ('accounts', 'contractor_profiles')
          OR (c.contype = 'f' AND c.conrelid = 'accounts'::regclass AND c.confrelid = 'accounts'::regclass)
       ORDER BY 1`);
    const found = [...new Set(rows.map((r) => r.k))].sort();
    // contractor_profiles.account_id points at accounts too: it is the profile itself, read by the copy.
    const decided = [...COPIED.filter((k) => k !== 'contractor_profiles.account_id'), ...Object.keys(LEFT_OUT)].sort();
    assert.deepEqual(found, decided, 'a link to an account the copy has not decided about, or a decision about a link that is gone');
    for (const k of COPIED) assert.equal(k in LEFT_OUT, false, `${k} is both copied and left out`);
    for (const [k, why] of Object.entries(LEFT_OUT)) assert.ok(why.length > 10, `${k} is left out with no reason`);
  });

  test('every table the copy claims to read is read in its body', async () => {
    const body = (await db.query("SELECT pg_get_functiondef('account_data_copy()'::regprocedure) AS d")).rows[0].d;
    for (const t of new Set(COPIED.map((k) => k.split('.')[0]))) {
      assert.match(body, new RegExp(`\\bFROM ${t}\\b|\\bJOIN ${t}\\b`), `the copy does not read ${t}`);
    }
  });
});
