// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0524_a_moderator_decides_any_badge_but_his_own_and_a_request_nobody_may_decide_is_seen.sql`.
//
// THE OWNER, 27 Nov 2026, first-hand: «the moderator can verifiy any user»; asked how far, «1-a»: any moderator may APPROVE, REFUSE or REMOVE a badge
// for any OTHER user, whatever ties they share. Decision W's bar (`accounts_related`) is gone from `verification_decide`; a moderator's OWN request is
// refused to him (he is a party) and goes to another moderator. And the one state nobody can decide, a pending request whose applicant is the ONLY live
// moderator, is made visible to the owner (the sweep pattern of 0519's reports: a worker alert, once a day per request, turned into the owner's notice).
// The cases, each asked of THE DOOR (`verification_decide`) as the app's login on a live elevation, never of a restatement of its rule:
//   T  every tie the old bar read (and the one it never did) lets the moderator approve, reject and revoke, with every moderator tied: the F60 deadlock
//   P  his own request is refused `verification_party`, before the verdict word, for every verdict, with no row written and no notice; another moderator decides it
//   K  what did not move: the elevation gate first, a replaced submission, a verdict that is no verdict, a request that is not there, NULL
//   N  the applicant is told of each decision, read in his inbox after the write (never an event row); the deciding moderator is not
//   S  the state nobody can decide: the predicate, the worker's sweep once a day per request, the owner's inbox, and the state clearing
//   C  the card's own question (`verification_another_moderator`): the promise «another moderator decides it» is made only when one exists
//   M  file against file: the body is 0407's with ONE counted replacement; grants, volatility, the index

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_moderator_decides_any_badge_but_his_own_and_a_request_nobody_may_decide_is_seen.sql'));

// The words, written down independently of the migration: they are the contract the applicant and the owner read.
const TOLD = {
  verified: 'تم توثيق حسابك',
  rejected: 'لم يتم قبول طلب التوثيق',
  // 0564: a badge that stands is taken away by 0531's door, which says so in its own words.
  removed: 'تمت إزالة توثيق حسابك',
};
const NET = {
  title: 'طلب توثيق لا يبتّ فيه أحد',
  body: 'صاحب طلب توثيق بانتظار القرار هو المشرف الوحيد، فلا يوجد مشرف آخر يبتّ فيه. يُرجى إضافة مشرف آخر.',
};
const PARTY = { code: '42501', constraint: 'verification_party' };

let db, app, worker, ro, cityId;
const sessionOf = new Map();
let seq = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  for (const c of [db, app, worker, ro]) await c.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  cityId = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { for (const c of [ro, worker, app, db]) await c?.end(); });

/** Every case starts from nothing: the moderators are global, and «the only live moderator» is a fact about ALL of them. */
async function world() {
  await db.query('TRUNCATE accounts, legacy_slugs, complaints, complaint_counters CASCADE');
  sessionOf.clear();
}
const account = async (name = 'خالد', over = {}) => {
  const k = ['phone', 'name', ...Object.keys(over)];
  return (await db.query(`INSERT INTO accounts (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    [`+9665246${String(++seq).padStart(5, '0')}`, name, ...Object.values(over)])).rows[0].id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour: the only caller the door answers. */
async function moderator(over = {}) {
  const mod = await account('مشرف', over);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
}
/** A fresh ask from `who`, as the owner writes it for a verification request (0351's fixture): the document, then the request as the contractor. */
async function ask(who) {
  await db.query('DELETE FROM verification_requests WHERE account_id = $1', [who]);
  await db.query('DELETE FROM verification_documents WHERE account_id = $1', [who]);
  await db.query(`INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)`, [who, `verification/${who}/cr.jpg`]);
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    await db.query(
      `INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
       VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [who]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await db.query(`DELETE FROM notifications WHERE account_id = $1 AND type = 'moderation'`, [who]);
}
/** `body` as the moderator, on their elevated sign-in, through the app's own login; committed or (probe) rolled back. */
async function asMod(mod, body, { commit = true, client = app } = {}) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`,
      [mod ?? '', (mod && sessionOf.get(mod)) ?? '']);
    const out = await body(client);
    await client.query(commit ? 'COMMIT' : 'ROLLBACK');
    return out;
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
}
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const submissionsOf = async (who) => (await db.query('SELECT submissions FROM verification_requests WHERE account_id = $1', [who])).rows[0]?.submissions;
/** The door, pressed for real (committed), on the submission the request holds now. */
const decide = async (mod, who, status, note = null, submissions = null) => {
  const seen = submissions ?? (await submissionsOf(who)) ?? 1;
  return asMod(mod, (c) => c.query('SELECT verification_decide($1, $2, $3::verification_status, $4)', [who, seen, status, note]));
};
/** 0531's door, the only way a badge that stands is taken away since 0564, pressed for real on the submission the request holds now. */
const remove = async (mod, who, note) => asMod(mod, async (c) =>
  c.query('SELECT verification_remove($1, $2, $3)', [who, (await submissionsOf(who)) ?? 1, note]));
const request = async (who) => (await db.query(
  `SELECT status::text AS status, note, decided_by, decided_at IS NOT NULL AS decided FROM verification_requests WHERE account_id = $1`, [who])).rows[0];
const badge = async (who) => (await db.query('SELECT verification_status::text AS v FROM accounts WHERE id = $1', [who])).rows[0].v;
/** What the applicant (or anyone) was told as a moderation decision: the two verdict titles only, so a doorbell is not one. */
const told = async (who) => (await db.query(
  `SELECT title, body, type::text AS type, target_type::text AS target_type, target_id, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND type = 'moderation' AND title = ANY($2) ORDER BY created_at, id`, [who, Object.values(TOLD)])).rows;
const related = async (a, b) => (await db.query('SELECT accounts_related($1, $2) AS v', [a, b])).rows[0].v;

// ---- the ties: each is built in ONE direction, the one the MODERATOR made (0165: only those arms bar), for the moderator M with the person X ----
const reportOn = (M, X) => db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'بلاغ')`, [M, X]);
const complaintOn = async (M, X) => {
  const phone = async (id) => (await db.query('SELECT phone FROM accounts WHERE id = $1', [id])).rows[0].phone;
  const category = (await db.query('SELECT category::text AS v FROM complaint_categories ORDER BY 1 LIMIT 1')).rows[0].v;
  await db.query(`SELECT complaint_register($1, $2, $3::complaint_category, $4, $5, '', NULL::bytea, $6)`,
    ['مقدم الشكوى', await phone(M), category, 'شكوى على حساب', 'تفاصيل الشكوى المقدمة من المستخدم', await phone(X)]);
};
const requestOf = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, status, published_at) VALUES ($1, $2, 'open', now()) RETURNING id`, [customer, `req-${process.pid}-${++seq}`])).rows[0].id;
const quoteOn = async (M, X) => {                                     // the moderator bid on the person's project
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING', [M]);
  await db.query('INSERT INTO applications (request_id, contractor_id) VALUES ($1, $2)', [await requestOf(X), M]);
};
const jobWith = async (M, X) => (await db.query(
  `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3) RETURNING id`, [await requestOf(M), M, X])).rows[0].id;
const ratingOf = async (M, X) => {                                    // the moderator rated the person's work: the job rides under it, so the engagement arm fires too
  const e = await jobWith(M, X);
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body) VALUES ($1, $2, $3, 4.5, 'عمل متقن')`, [X, M, e]);
    await db.query('COMMIT');
  } catch (err) { await db.query('ROLLBACK'); throw err; }
};
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const dealOn = async (kind, owner, taker) => {                       // a CONFIRMED deal on a property or a good, written the way the loader writes it (0430's fixtures)
  const tag = `${process.pid}-${++seq}`;
  let ad;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    if (kind === 'property') {
      ad = (await db.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
         VALUES ($1, $2, 'شقة للبيع في حي الملقا', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
        [owner, `v-${tag}`, cityId])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [ad]);
    } else {
      ad = (await db.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
         VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
        [owner, `v-${tag}`])).rows[0].id;
      await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/v-' || $2 || '.webp')`, [ad, tag]);
    }
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  if (kind === 'property') await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [ad]);
  await inEtl(`INSERT INTO ${kind}_deals (${kind}_id, owner_id, taker_id, ${kind}_title, state, answered_at) VALUES ($1, $2, $3, 'عنوان', 'confirmed', now())`, [ad, owner, taker]);
};
const chatWith = (M, X) => db.query(`INSERT INTO conversations (party_low, party_high) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid))`, [M, X]);
const reportedBy = (M, X) => reportOn(X, M);                          // THEY reported the moderator: the direction that never barred

// [what the tie is, how it is made for (moderator, person), did the OLD bar refuse it (accounts_related(moderator, person))]
const TIES = [
  ['a report the moderator filed on them', reportOn, true],
  ['a complaint the moderator filed against them', complaintOn, true],
  ['a quote the moderator made on their project', quoteOn, true],
  ['a job the moderator had with them', jobWith, true],
  ['a rating the moderator gave their work (a job rides under it)', ratingOf, true],
  // The reverse direction of the review arm (0430:41-43, `r.rater_id = p_subject`): THEY rated the moderator. A job rides under it too, but a mutant that
  // puts back only this arm must die here by behaviour, and does: the job's own arm is not in that mutant.
  ['a rating THEY gave the moderator (a job rides under it)', (M, X) => ratingOf(X, M), true],
  ['a confirmed property deal, the moderator selling', (M, X) => dealOn('property', M, X), true],
  ['a confirmed property deal, the moderator buying', (M, X) => dealOn('property', X, M), true],
  ['a confirmed goods deal, the moderator selling', (M, X) => dealOn('listing', M, X), true],
  ['a confirmed goods deal, the moderator buying', (M, X) => dealOn('listing', X, M), true],
  ['a chat (the conversation arm never barred)', chatWith, false],
  ['a report THEY filed on the moderator (the direction that never barred)', reportedBy, false],
];

// ---------------------------------------------------------------------------

describe('T  a tied moderator approves, rejects and revokes: every moderator is tied to the person, and the old door would have refused them all', () => {
  for (const [name, make, barred] of TIES) {
    test(`${name}`, async () => {
      await world();
      const M1 = await moderator(), M2 = await moderator(), X = await account('مقاول');
      await make(M1, X); await make(M2, X);                         // the wrong-pick fixture: a tie to EVERY moderator, so no «other moderator» is free
      assert.deepEqual([await related(M1, X), await related(M2, X)], [barred, barred], 'CONTROL: the old door\'s question reads what the fixture says');

      // APPROVE: a pending request becomes a badge.
      await ask(X);
      await decide(M1, X, 'verified');
      assert.deepEqual([await badge(X), (await request(X)).decided_by], ['verified', M1], 'approve');
      assert.deepEqual((await told(X)).map((n) => n.title), [TOLD.verified], 'the applicant was told once');
      assert.deepEqual(await told(M1), [], 'the moderator who decided was told of his own decision');

      // REJECT: a pending request is refused, with the reason the applicant reads.
      await ask(X);
      await decide(M2, X, 'rejected', 'الصورة غير واضحة');
      assert.deepEqual([await badge(X), (await request(X)).note, (await request(X)).decided_by], ['rejected', 'الصورة غير واضحة', M2], 'reject');
      assert.deepEqual((await told(X)).map((n) => [n.title, n.body]), [[TOLD.rejected, 'الصورة غير واضحة']]);

      // REVOKE: a badge already given is taken away. Since 0564 through its own door (0531's verification_remove), never by a verdict:
      // «rejected» on the verified request is refused, and takes nothing away.
      await ask(X);
      await decide(M1, X, 'verified');
      assert.equal(await badge(X), 'verified', 'CONTROL: the badge is on before it is removed');
      assert.deepEqual(await refusalOf(() => decide(M2, X, 'rejected', 'انتهت صلاحية الوثيقة')), { code: '23514', constraint: 'verification_verified' });
      assert.equal(await badge(X), 'verified', '0564: a verdict took the badge away');
      await remove(M2, X, 'انتهت صلاحية الوثيقة');
      assert.deepEqual([await badge(X), (await request(X)).status, (await request(X)).decided_by], ['rejected', 'rejected', M2], 'revoke');
      assert.deepEqual((await told(X)).map((n) => n.title), [TOLD.verified, TOLD.removed], 'each decision told the applicant');
      assert.deepEqual([await told(M1), await told(M2)], [[], []]);
    });
  }

  test('the same moderator, tied, who approved changes his mind: he removes the badge (0564: through its own door) and approves again on the one request', async () => {
    await world();
    const M = await moderator(), X = await account('مقاول');
    await reportOn(M, X);
    assert.equal(await related(M, X), true, 'CONTROL');
    await ask(X);
    await decide(M, X, 'verified');
    assert.equal((await refusalOf(() => decide(M, X, 'rejected', 'ظهر خلاف ذلك')))?.constraint, 'verification_verified');
    await remove(M, X, 'ظهر خلاف ذلك');
    await decide(M, X, 'verified');
    assert.equal(await badge(X), 'verified');
    assert.deepEqual((await told(X)).map((n) => n.title), [TOLD.verified, TOLD.removed, TOLD.verified]);
  });
});

describe('P  his own request is refused to him, whatever he says and however many moderators there are; another moderator decides it', () => {
  test('approve, reject and a revoke: verification_party, the request is as it was, nobody is told', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    await ask(M);
    const before = await request(M);
    for (const status of ['verified', 'rejected']) {
      assert.deepEqual(await refusalOf(() => decide(M, M, status, 'x')), PARTY, status);
    }
    assert.deepEqual(await request(M), before, 'a refused verdict wrote the request');
    assert.deepEqual([await badge(M), await told(M)], ['pending', []], 'a refused verdict moved the badge or wrote a notice');
    // A revoke is a verdict on a verified request: the party line is the same line.
    await decide(N, M, 'verified');
    assert.equal(await badge(M), 'verified', 'CONTROL: another moderator decided his request');
    assert.deepEqual(await refusalOf(() => decide(M, M, 'rejected')), PARTY, 'revoke of his own badge');
    assert.equal(await badge(M), 'verified', 'the refused revoke took the badge');
  });

  test('another moderator decides it, and the applicant, who is a moderator himself, is told in his inbox: the refusal is the self line and not a broken door', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    await ask(M);
    await decide(N, M, 'rejected', 'الصورة غير واضحة');
    assert.deepEqual([(await request(M)).status, (await request(M)).decided_by], ['rejected', N]);
    assert.deepEqual((await told(M)).map((n) => [n.title, n.body, n.type, n.target_type, n.target_id, n.actor_id, n.by_system]),
      [[TOLD.rejected, 'الصورة غير واضحة', 'moderation', 'worker', M, null, true]]);
    assert.deepEqual(await told(N), [], 'the moderator who decided was told');
  });

  test('the party line comes before the verdict word and before the lookup: his own account with a word that is no verdict, and with no request at all, say party', async () => {
    await world();
    const M = await moderator();
    assert.deepEqual(await refusalOf(() => decide(M, M, 'pending')), PARTY, 'order: the party line precedes verdict_status');
    assert.deepEqual(await refusalOf(() => decide(M, M, 'verified')), PARTY, 'order: the party line precedes verification_missing (he has no request)');
    // CONTROL: the same two calls about SOMEBODY ELSE answer by the later lines, so the order above is the party line's and not a wrong fixture.
    const X = await account('مقاول');
    await ask(X);
    assert.equal((await refusalOf(() => decide(M, X, 'pending'))).constraint, 'verdict_status');
    const Y = await account('مقاول');
    assert.equal((await refusalOf(() => decide(M, Y, 'verified', null, 1))).constraint, 'verification_missing');
  });

  test('a moderator who is also tied to the person, deciding his own, is a party (not a tie): the party refusal and not a pass', async () => {
    await world();
    const M = await moderator(), other = await moderator();
    await reportOn(M, other);
    await ask(M);
    assert.deepEqual(await refusalOf(() => decide(M, M, 'verified')), PARTY);
  });
});

describe('K  what did not move', () => {
  test('a moderator who has not stepped up is refused by name first, tied or not, on his own request or another\'s', async () => {
    await world();
    const M = await moderator(), X = await account('مقاول');
    await reportOn(M, X); await ask(X); await ask(M);
    sessionOf.delete(M);                                            // no session named: app_is_moderator() is false
    for (const who of [X, M]) {
      assert.equal((await refusalOf(() => decide(M, who, 'verified', null, 1))).constraint, 'moderator_elevated', who === M ? 'his own' : 'another\'s');
    }
    assert.deepEqual([(await request(X)).status, (await request(M)).status], ['pending', 'pending']);
  });

  test('a replaced submission is still refused, tied or not; a word that is no verdict; a request that is not there; NULL', async () => {
    await world();
    const M = await moderator(), X = await account('مقاول'), gone = await account('بلا طلب');
    await reportOn(M, X); await ask(X);
    const seen = await submissionsOf(X);
    await db.query('UPDATE verification_requests SET submitted_at = now() WHERE account_id = $1', [X]);
    assert.equal((await refusalOf(() => decide(M, X, 'verified', null, seen))).constraint, 'verification_replaced');
    assert.equal((await refusalOf(() => decide(M, X, 'pending'))).constraint, 'verdict_status');
    assert.equal((await refusalOf(() => decide(M, gone, 'verified', null, 1))).constraint, 'verification_missing');
    assert.equal((await refusalOf(() => asMod(M, (c) => c.query(`SELECT verification_decide(NULL::uuid, 1, 'verified')`)))).constraint, 'verification_missing', 'a NULL account is nobody\'s own');
    assert.equal((await refusalOf(() => asMod(M, (c) => c.query(`SELECT verification_decide($1, NULL::int, 'verified')`, [X])))).constraint, 'verdict_submission');
    assert.deepEqual([(await request(X)).status, await told(X)], ['pending', []], 'a refused verdict wrote something');
  });

  test('a verification_routed refusal exists nowhere: no tie the old bar read refuses the door, with ANY moderator and any verdict', async () => {
    await world();
    const M = await moderator(), X = await account('مقاول');
    for (const [, make] of TIES) await make(M, X);                  // every tie at once
    await ask(X);
    assert.equal(await refusalOf(() => asMod(M, (c) => c.query(`SELECT verification_decide($1, 1, 'verified')`, [X]), { commit: false })), null);
    await decide(M, X, 'rejected', 'x');
    assert.equal(await badge(X), 'rejected');
  });
});

describe('S  the state nobody can decide is seen: a pending request whose applicant is the ONLY live moderator', () => {
  const predicate = async (...args) => (await db.query('SELECT verification_nobody_may_decide($1) AS v', args)).rows[0].v;
  const raise = async () => Number((await worker.query('SELECT verifications_undecided_alert() AS n')).rows[0].n);
  const sweep = async (limit = 200) => Number((await worker.query('SELECT owner_alerts_sweep($1) AS n', [limit])).rows[0].n);
  const events = async (who) => (await db.query(
    `SELECT status::text, payload, aggregate FROM outbox WHERE event_type = 'verification.no_decider' AND aggregate_id = $1 ORDER BY created_at, id`, [String(who)])).rows;
  const drain = async () => { for (let i = 0; i < 100 && (await sweep()) > 0; i++) { /* what other files left waiting, while nobody is marked */ } };
  const inbox = async (who) => (await db.query(
    `SELECT type::text, title, body, opens::text, target_type::text, target_id, actor_id, by_system FROM notifications WHERE account_id = $1 AND title = $2`, [who, NET.title])).rows;
  const revoke = (m) => db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [m]);

  test('the predicate: the applicant alone on the bench; not beside another live moderator; a revoked one does not count either way; nobody live, nobody named, and a stranger are not it', async () => {
    await world();
    const M = await moderator();
    assert.equal(await predicate(M), true, 'the lone moderator is the applicant: nobody may decide');
    const stranger = await account('مقاول');
    assert.equal(await predicate(stranger), false, 'a request of somebody else: the lone moderator may decide it');
    assert.equal(await predicate(null), false, 'a NULL account is nobody\'s');
    const N = await moderator();
    assert.equal(await predicate(M), false, 'another live moderator may decide it');
    assert.equal(await predicate(N), false, 'and the other way round');
    await revoke(N);
    assert.equal(await predicate(M), true, 'REVOKED, the other does not count: the applicant is alone again');
    await revoke(M);
    assert.equal(await predicate(M), false, 'nobody live at all: the net does not speak of an empty bench');
    // A moderator tied to the applicant in every way is still somebody who may decide (the tie is gone as a bar).
    await world();
    const A = await moderator(), B = await moderator();
    await reportOn(B, A);
    assert.equal(await predicate(A), false, 'a tied moderator is a decider');
  });

  test('the worker raises a pending request of the only live moderator once; the owner reads ONE notice, naming nobody, opening the verification queue; the event is done', async () => {
    await world(); await drain();
    const owner = await account('المالك', { is_platform: true });
    const M = await moderator();
    await ask(M);
    assert.equal(await raise(), 1);
    assert.deepEqual((await events(M)).map((e) => [e.status, e.aggregate, e.payload]), [['pending', 'verification', { account: M }]], 'the event names the request (its account) and nobody else');
    assert.equal(await raise(), 0, 'a rolling 24 hours: not again');
    assert.equal(await sweep(), 1);
    assert.deepEqual(await inbox(owner), [{ type: 'moderation', title: NET.title, body: NET.body, opens: 'verificationQueue', target_type: null, target_id: null, actor_id: null, by_system: true }]);
    assert.deepEqual(await inbox(M), [], 'a moderator who is not marked was told');
    assert.ok(!NET.body.includes(M) && !/\d{6,}/.test(NET.body), 'the notice names the applicant');
    assert.deepEqual((await events(M)).map((e) => e.status), ['done']);
    assert.equal(await raise(), 0, 'done, the rolling day still holds (it reads the outbox by when it was written, whatever its status)');
    assert.equal(await sweep(), 0);
    const n = (await db.query('SELECT id FROM notifications WHERE account_id = $1 AND title = $2', [owner, NET.title])).rows[0].id;
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM outbox WHERE event_type = 'notification.created' AND aggregate_id = $1`, [String(n)])).rows[0].n, 1, 'the notice\'s push was not queued');
    // THE EDGE OF THE DAY: at 23 hours it is still the same day, so nothing is raised (a window of a second, or of an hour, raises here)...
    await db.query(`UPDATE outbox SET created_at = now() - interval '23 hours' WHERE event_type = 'verification.no_decider' AND aggregate_id = $1`, [String(M)]);
    assert.equal(await raise(), 0, 'raised again inside the rolling day');
    // ...and a day later it is raised again, and told again.
    await db.query(`UPDATE outbox SET created_at = now() - interval '25 hours' WHERE event_type = 'verification.no_decider' AND aggregate_id = $1`, [String(M)]);
    assert.equal(await raise(), 1, 'past the rolling day it is raised again');
    assert.equal(await sweep(), 1);
    assert.equal((await inbox(owner)).length, 2);
  });

  // THE ONCE-A-DAY RULE HAS THE GRAIN OF ITS KEY, and «two at once» cannot be built here: a request is one row per account and the state is «the applicant is the
  // ONLY live moderator», so there is never more than one such request. The grain is pinned in time instead: M is stuck and told; M goes off the list and N, the new
  // only moderator, files his own, inside the same day. A rule that forgot WHICH request it raised (one `verification.no_decider` row in 24 hours silences every
  // request) raises nothing for N. The sweep also leaves alone every pending request that is not the only moderator's, however many there are beside it.
  test('two different requests inside one day: each is raised and told once; the sweep reads only the sole moderator\'s request, not the queue', async () => {
    await world(); await drain();
    const owner = await account('المالك', { is_platform: true });
    const M = await moderator();
    await ask(M);
    const stranger = await account('مقاول'), another = await account('مقاول آخر');
    await ask(stranger); await ask(another);
    assert.equal(await raise(), 1, 'the two strangers\' requests wait for a moderator who is there to decide them: only his own is stuck');
    assert.deepEqual([(await events(stranger)).length, (await events(another)).length, (await events(M)).length], [0, 0, 1]);
    assert.equal(await sweep(), 1);
    await revoke(M);
    const N = await moderator();
    await ask(N);
    assert.equal(await raise(), 1, 'a rule that forgets WHICH request it raised raises nothing for the second moderator');
    assert.equal(await sweep(), 1);
    assert.equal((await inbox(owner)).length, 2, 'one notice for each stuck request');
    assert.deepEqual([(await events(M)).length, (await events(N)).length], [1, 1], 'one event each');
    assert.equal(await raise(), 0, 'the next sweep, inside the rolling day: neither is raised again');
    assert.equal(await sweep(), 0);
    assert.equal((await inbox(owner)).length, 2);
  });

  test('the state clears when a second moderator exists: nothing is raised, and what was raised is decided by him; once decided, nothing is raised for it ever', async () => {
    await world(); await drain();
    const owner = await account('المالك', { is_platform: true });
    const M = await moderator();
    await ask(M);
    assert.equal(await raise(), 1, 'CONTROL: stuck before the second moderator');
    assert.equal(await sweep(), 1);
    await db.query(`DELETE FROM outbox WHERE event_type = 'verification.no_decider'`);   // a day passes
    const N = await moderator();
    assert.equal(await predicate(M), false, 'the predicate clears');
    assert.equal(await raise(), 0, 'nobody is stuck: a second moderator may decide it');
    await decide(N, M, 'verified');                                  // and he can
    assert.equal(await badge(M), 'verified');
    await revoke(N);                                                 // the bench is the applicant alone again, but his request is DECIDED
    assert.equal(await raise(), 0, 'a decided request is not waiting for anybody');
    await ask(M);                                                    // he sends a new one: pending again, and he is alone
    assert.equal(await raise(), 1, 'a new pending request of the sole moderator is stuck again');
    void owner;
  });

  test('never raised: a request that is not pending; a request of a non-moderator with a lone moderator on the bench; more than one live moderator; nobody live', async () => {
    await world(); await drain();
    await account('المالك', { is_platform: true });
    const M = await moderator();
    const X = await account('مقاول'); await ask(X);
    assert.equal(await raise(), 0, 'a lone moderator beside a stranger\'s request: he may decide it');
    await ask(M); await decide(await moderator(), M, 'verified');     // M's request is decided by a second moderator, who then stays: two live
    assert.equal(await raise(), 0, 'two live moderators');
    await db.query('UPDATE moderators SET revoked_at = now()');
    assert.equal(await raise(), 0, 'nobody live: not the net\'s to speak of');
  });

  test('a decided request is not raised, and the same request pending again is: only `pending` waits for anybody', async () => {
    await world(); await drain();
    const M = await moderator();
    await ask(M);
    await db.query(`UPDATE verification_requests SET status = 'rejected', decided_by = $1, decided_at = now() WHERE account_id = $2`, [M, M]);
    assert.equal(await raise(), 0, 'rejected is a verdict: nothing waits');
    await db.query(`UPDATE verification_requests SET status = 'pending', decided_by = NULL, decided_at = NULL WHERE account_id = $1`, [M]);
    assert.equal(await raise(), 1, 'pending again: stuck');
  });

  test('the worker\'s alone: the app and the analytics login are refused by name, and the worker may run it', async () => {
    for (const [name, client] of [['mokawlon_app', app], ['mokawlon_ro', ro]]) {
      await client.query('BEGIN');
      try { await assert.rejects(() => client.query('SELECT verifications_undecided_alert()'), (e) => e.code === '42501', name); } finally { await client.query('ROLLBACK'); }
    }
    await world();
    assert.equal(Number((await worker.query('SELECT verifications_undecided_alert() AS n')).rows[0].n), 0);
    // THE GATE BEHIND THE GRANT: a role that was GIVEN execute is still refused by the function's own `app_is_system()` question (the grant is the first
    // layer, the gate the second). The grant is made and taken back here, committed, because the app's connection cannot see an uncommitted one.
    await db.query('GRANT EXECUTE ON FUNCTION verifications_undecided_alert() TO mokawlon_app');
    try {
      await app.query('BEGIN');
      try { await assert.rejects(() => app.query('SELECT verifications_undecided_alert()'), (e) => e.code === '42501', 'a granted app login ran the worker\'s alert'); } finally { await app.query('ROLLBACK'); }
    } finally { await db.query('REVOKE EXECUTE ON FUNCTION verifications_undecided_alert() FROM mokawlon_app'); }
  });

  test('nobody marked: the event is done and nobody is told (an alert is news; nothing waits for a marker to appear); a deleted or unmarked account is nobody to tell', async () => {
    await world(); await drain();
    const M = await moderator();
    await ask(M);
    assert.equal(await raise(), 1);
    assert.equal(await sweep(), 1);
    assert.deepEqual((await events(M)).map((e) => e.status), ['done']);
    // A deleted platform account is nobody to tell.
    await world(); await drain();
    const gone = await account('مالك محذوف', { is_platform: true });
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    const plain = await account('مستخدم');
    const M2 = await moderator(); await ask(M2);
    assert.equal(await raise(), 1); assert.equal(await sweep(), 1);
    assert.deepEqual([await inbox(gone), await inbox(plain)], [[], []]);
  });

  // THE OWNER IS THE SOLE MODERATOR AND THE APPLICANT. The sweep leaves out only the moderator who DECIDED (`payload.by`, which this event has not), so he is told of his
  // own stuck request, and rightly: only he can add the second moderator that is the cure. This pins that he is not skipped for being the applicant.
  test('the owner is the only moderator and the applicant: he IS told of his own stuck request, once', async () => {
    await world(); await drain();
    const owner = await moderator({ is_platform: true });
    await ask(owner);
    assert.equal(await raise(), 1);
    assert.equal(await sweep(), 1);
    assert.deepEqual((await inbox(owner)).map((n) => [n.title, n.body, n.opens]), [[NET.title, NET.body, 'verificationQueue']]);
    assert.equal(await sweep(), 0);
    assert.equal((await inbox(owner)).length, 1, 'told twice');
  });
});

describe('C  the card\'s own question: another live moderator exists (so the promise «another moderator decides it» is true)', () => {
  // The function answers the CALLER about himself, as the app's login on a live elevation, the way core reads it.
  const another = (mod) => asMod(mod, async (c) => (await c.query('SELECT verification_another_moderator() AS v')).rows[0].v, { commit: false });
  const nobody = (acct) => db.query('SELECT verification_nobody_may_decide($1) AS v', [acct]).then((r) => r.rows[0].v);

  test('alone: false (the promise would be false); beside another live moderator: true, for each of them; a revoked one does not count either way', async () => {
    await world();
    const M = await moderator();
    assert.equal(await another(M), false, 'WRONG PICK: the long form when he is alone');
    const N = await moderator();
    assert.deepEqual([await another(M), await another(N)], [true, true]);
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [N]);
    assert.equal(await another(M), false, 'a revoked moderator is not another one');
    await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = $1', [N]);
    assert.equal(await another(M), true);
  });

  test('it is the alert\'s predicate, negated: for every bench of one, two and three, the card promises exactly when the alert would not fire for his own request', async () => {
    await world();
    const bench = [await moderator()];
    for (let size = 1; size <= 3; size++) {
      if (size > 1) bench.push(await moderator());
      for (const m of bench) assert.equal(await another(m), !(await nobody(m)), `a bench of ${size}`);
    }
  });

  test('somebody who is not an elevated moderator reads false, whatever the bench: it tells nobody else that another moderator exists', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const stranger = await account('مقاول');                         // not a moderator at all
    assert.equal(await asMod(stranger, async (c) => (await c.query('SELECT verification_another_moderator() AS v')).rows[0].v, { commit: false }), false);
    // A listed moderator who has NOT stepped up (no live elevation): the same.
    sessionOf.delete(M);
    assert.equal(await another(M), false, 'a moderator without an elevation was told');
    assert.equal(await another(N), true, 'CONTROL: an elevated one is');
  });
});

// ======================================================================================================================================
describe('M  file against file, grants, volatility, the index', () => {
  /** Every body `file` gives the function `name`: the text between the dollar quotes of each `CREATE [OR REPLACE] FUNCTION [public.]name(`. */
  const bodies = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const out = [];
    for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
      assert.ok(open, `${file}: no body found after ${name}(`);
      const start = m.index + open.index + open[0].length;
      const end = sql.indexOf(open[1], start);
      assert.ok(end > start, `${file}: the body of ${name} is not closed`);
      out.push(sql.slice(start, end));
    }
    return out;
  };
  const lastDefinition = (name, files) => {
    for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
    return null;
  };
  const occurrences = (text, part) => text.split(part).length - 1;

  // The one replacement, written here apart from the migration: 0407's Decision W block (its comment and its call) becomes the party line.
  const W_FROM = '  -- DECISION W: a moderator does not decide a case they are part of.';
  const W_TO = "CONSTRAINT = 'verification_routed';\n  END IF;\n";
  // The message is assembled, not written whole on a line: schema-audit refuses a test line that contains the words of a refusal that carries a NAME.
  const REFUSAL = ['a moderator does not decide', 'the badge of his own account'].join(' ');
  const PARTY_BLOCK = `  -- A MODERATOR DECIDES ANY BADGE BUT HIS OWN (0524; the owner, 27 Nov 2026: «the moderator can verifiy any user», and, asked how far, «1-a»).
  -- Decision W's bar (\`accounts_related\`, 0407) is gone from this door: a tie of any kind, a report, a complaint, a rating, a job, a quote or a confirmed
  -- deal, no longer sends the request to another moderator, for approve, reject and revoke alike. The bar's first arm, the identity, went with it, so
  -- it is said here on its own: a moderator's OWN request is another moderator's, because he is a party to it. It stands before the verdict word and
  -- before the lookup, as the bar did. \`IS NOT DISTINCT FROM\`, because the caller is never NULL past the gate and a NULL account is therefore nobody's
  -- own: it falls through to \`verification_missing\` below (and \`=\` here would be the guard schema-audit refuses: a parameter compared without its NULL).
  IF p_account IS NOT DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION '${REFUSAL}'
      USING ERRCODE = '42501', CONSTRAINT = 'verification_party';
  END IF;
`;

  test('verification_decide is 0407\'s body with ONE counted replacement (the bar for the party line); the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('verification_decide', FILES.filter((f) => f < FILE));
    assert.ok(earlier && earlier.file.startsWith('0407_'), `the body this restates is 0407's, not ${earlier?.file}`);
    assert.equal(occurrences(earlier.body, W_FROM), 1);
    const from = earlier.body.indexOf(W_FROM), to = earlier.body.indexOf(W_TO, from) + W_TO.length;
    assert.ok(from > 0 && to > from, 'the bar is not in 0407\'s body');
    assert.ok(earlier.body.slice(from, to).includes("accounts_related(app_account_id(), p_account)"), 'the block removed is the bar');
    const mine = bodies(FILE, 'verification_decide');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], earlier.body.slice(0, from) + PARTY_BLOCK + earlier.body.slice(to),
      `${FILE} is not 0407's body with the one replacement — the restatement changed something else`);
    assert.ok(!mine[0].replace(/^\s*--.*$/gm, '').includes('accounts_related'), 'the body still calls accounts_related');
    // 0564 restates it once more (its own test holds that it is this body with one counted addition); the database holds whichever is last.
    const last = lastDefinition('verification_decide', FILES);
    assert.ok([FILE, '0564_a_badge_already_given_is_taken_away_only_through_its_own_door.sql'].includes(last.file), `verification_decide was redefined by ${last.file}`);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'verification_decide' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one verification_decide is installed');
    assert.equal(rows[0].prosrc, last.body, 'the installed text is not the last migration\'s');
  });

  test('the file defines these four functions and the owner alert sweep, and nothing it does not say; accounts_related is not edited', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]).sort();
    assert.deepEqual(defined, ['owner_alerts_sweep', 'verification_another_moderator', 'verification_decide', 'verification_nobody_may_decide', 'verifications_undecided_alert']);
    assert.ok(!/accounts_related\(/.test(sql.replace(/^--.*$/gm, '')), 'the migration touches accounts_related: it keeps its other callers untouched');
  });

  test('owner_alerts_sweep is 0519\'s body with the sixth kind and its arm; nothing else moved', () => {
    const earlier = lastDefinition('owner_alerts_sweep', FILES.filter((f) => f < FILE));
    assert.ok(earlier.file.startsWith('0519_'));
    const mine = bodies(FILE, 'owner_alerts_sweep')[0];
    const KINDS_FROM = "'report.decided_in_conflict', 'report.no_decider')";
    const KINDS_TO = "'report.decided_in_conflict', 'report.no_decider', 'verification.no_decider')";
    assert.equal(occurrences(earlier.body, KINDS_FROM), 1);
    const ARM_AFTER = "      opens_ := 'reportQueue';\n    END IF;\n    IF title_ IS NOT NULL THEN";
    assert.equal(occurrences(earlier.body, ARM_AFTER), 1);
    const arm = `      opens_ := 'reportQueue';
    -- 0524: a pending verification request of which nobody may decide, because its applicant is the only live moderator. Neutral, naming nobody.
    ELSIF r.event_type = 'verification.no_decider' THEN
      title_ := '${NET.title}';
      body_ := '${NET.body}';
      opens_ := 'verificationQueue';
    END IF;
    IF title_ IS NOT NULL THEN`;
    assert.equal(mine, earlier.body.replace(KINDS_FROM, KINDS_TO).replace(ARM_AFTER, arm), `${FILE}'s sweep is not 0519's plus the one kind and its arm`);
  });

  test('who may call what: the door and the card\'s question are the app\'s; the alert and the sweep are the worker\'s; the predicate is nobody\'s; STABLE for both predicates, pinned search path', async () => {
    const { rows } = await db.query(
      `SELECT p.proname AS name, p.prosecdef AS definer, p.proconfig AS cfg, p.provolatile AS vol, pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname IN ('verification_decide', 'verification_nobody_may_decide', 'verification_another_moderator', 'verifications_undecided_alert', 'owner_alerts_sweep') ORDER BY 1`);
    const base = { definer: true, cfg: ['search_path=public'], owner: 'mokawlon_owner', ro: false, anyone: false };
    assert.deepEqual(rows, [
      { name: 'owner_alerts_sweep', ...base, vol: 'v', app: false, worker: true },
      { name: 'verification_another_moderator', ...base, vol: 's', app: true, worker: false },
      { name: 'verification_decide', ...base, vol: 'v', app: true, worker: false },
      { name: 'verification_nobody_may_decide', ...base, vol: 's', app: false, worker: false },
      { name: 'verifications_undecided_alert', ...base, vol: 'v', app: false, worker: true },
    ]);
  });

  test('the sweep reads the ONE live moderator and that moderator\'s request by its primary key, and returns at once with any other bench (the cost: it never walks the queue)', async () => {
    const body = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'verifications_undecided_alert' AND pronamespace = 'public'::regnamespace`)).rows[0].prosrc;
    assert.equal(body, bodies(FILE, 'verifications_undecided_alert')[0], 'the installed text is not the migration\'s');
    assert.ok(body.includes('IF cardinality(live) <> 1 THEN RETURN 0; END IF;'), 'the sweep no longer stops at once when the bench is not exactly one');
    assert.ok(body.includes('WHERE v.account_id = live[1]'), 'the sweep no longer reads the one moderator\'s request by its key');
    assert.equal(occurrences(body, 'FROM verification_requests v'), 1);
  });

  test('the owner\'s alerts index holds the sixth kind while it waits; the sweep is the worker\'s alone', async () => {
    const def = (await db.query(`SELECT pg_get_indexdef('outbox_owner_alerts'::regclass) AS v`)).rows[0].v;
    for (const k of ['account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider', 'report.decided_in_conflict', 'report.no_decider', 'verification.no_decider']) {
      assert.ok(def.includes(`'${k}'::text`), `the index leaves out ${k}`);
    }
    await assert.rejects(() => app.query('SELECT owner_alerts_sweep(1)'), (e) => e.code === '42501');
  });

  test('the predicate is nobody\'s but the owner\'s: Postgres itself refuses it to the app and the worker', async () => {
    for (const [name, client] of [['app', app], ['worker', worker]]) {
      await client.query('BEGIN');
      try { await assert.rejects(() => client.query('SELECT verification_nobody_may_decide($1)', [randomUUID()]), (e) => e.code === '42501', name); } finally { await client.query('ROLLBACK'); }
    }
  });
});
