// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0531_a_moderator_removes_a_badge_already_given_and_the_person_is_told.sql`.
//
// THE OWNER, 27 and 28 Nov 2026: any moderator may APPROVE, REFUSE or REMOVE a badge for any OTHER person, whatever ties they share; his own badge is another moderator's. The removal
// has a door of its own, `verification_remove`, so that «removal» means «the badge stands now»; it tells ONE person, in words of its own, and keeps a durable record.
// The cases, each asked of THE DOOR as the app's login on a live elevation, never of a restatement of its rule:
//   R  a verified account is removed by a TIED moderator: the request, the account, the other marks, the directory
//   N  the person is told, read in his inbox after the write (never an event row): the words, the type, the place, the push; and NOBODY ELSE is
//   P  his own badge is refused to him, before anything is read; another moderator removes it
//   G  the state guard and the other refusals, in their order; a refused removal writes nothing and tells nobody
//   S  a suspended person is removed and told; a deleted one is removed and told nothing
//   X  two moderators race on one badge: ONE wins, the person has ONE notice
//   T  a rename that commits while a removal waits: the removal is refused, the account stays `unverified`, nobody is told and nothing is recorded (delta LOW-1)
//   Q  the person asks again at once, and every live moderator is told on its own (0507), because the removal wrote `decided_by`
//   L  the record (`account_moderation`): one row per removal, the widened vocabulary, NULL-safe
//   M  file against file: one function; `verification_decide` is still 0524's; grants, volatility, search path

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
const FILE = FILES.find((f) => f.endsWith('_a_moderator_removes_a_badge_already_given_and_the_person_is_told.sql'));

// The words, written down independently of the migration: they are the contract the person reads.
const TITLE = 'تمت إزالة توثيق حسابك';
const HEAD = 'تمت إزالة توثيق حسابك بعد المراجعة';
const NOTE = (reason) => (reason ? `${HEAD}. السبب: «${reason}»` : HEAD);
const BODY = (reason) => `${NOTE(reason)}. يمكنك إرسال طلب توثيق جديد من «حسابي».`;
const BACK = 'طلب توثيق أُعيد إرساله للمراجعة';       // 0507's doorbell for a request sent again after a decision
const PARTY = { code: '42501', constraint: 'verification_party' };
const NOT_VERIFIED = { code: '23514', constraint: 'verification_not_verified' };

let db, app, worker, ro, cityId;
const sessionOf = new Map();
let seq = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  for (const c of [db, app, worker, ro]) { await c.connect(); await bounded(c); }
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  cityId = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { for (const c of [ro, worker, app, db]) await c?.end(); });

/** Every client of this file gives up instead of waiting for ever: a lock a test holds must never hang its own teardown (pwR5-B3's lesson). */
const bounded = (c) => c.query("SET lock_timeout = '20s'; SET statement_timeout = '60s'; SET idle_in_transaction_session_timeout = '90s'");

/** Every case starts from nothing: the moderators are global, and «another moderator exists» is a fact about ALL of them. */
async function world() {
  await db.query('TRUNCATE accounts, legacy_slugs, complaints, complaint_counters CASCADE');
  sessionOf.clear();
}
const account = async (name = 'خالد', over = {}) => {
  const k = ['phone', 'name', ...Object.keys(over)];
  return (await db.query(`INSERT INTO accounts (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    [`+9665247${String(++seq).padStart(5, '0')}`, name, ...Object.values(over)])).rows[0].id;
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
/** The verdict door (0524's), pressed for real: how a badge is GIVEN. */
const give = async (mod, who) => {
  const seen = (await submissionsOf(who)) ?? 1;
  return asMod(mod, (c) => c.query(`SELECT verification_decide($1, $2, 'verified'::verification_status, NULL)`, [who, seen]));
};
/** The removal door, pressed for real (committed), on the submission the request holds now unless said. */
const remove = async (mod, who, note = null, submissions = null) => {
  const seen = submissions ?? (await submissionsOf(who)) ?? 1;
  return asMod(mod, (c) => c.query('SELECT verification_remove($1, $2, $3)', [who, seen, note]));
};
/** A person whose badge stands: asked, then given by `by`. Everything the giving wrote for the person is cleared, so each case reads only what the removal writes. */
async function verified(by, name = 'مقاول') {
  const X = await account(name);
  await ask(X);
  await give(by, X);
  await db.query('DELETE FROM notifications WHERE account_id = $1', [X]);
  return X;
}
const request = async (who) => (await db.query(
  `SELECT status::text AS status, note, decided_by, decided_at, submissions FROM verification_requests WHERE account_id = $1`, [who])).rows[0];
const mirror = async (who) => (await db.query(
  `SELECT verification_status::text AS status, verification_note AS note, verified_at, nafath_verified_at FROM accounts WHERE id = $1`, [who])).rows[0];
const badge = async (who) => (await mirror(who)).status;
/** Every notice the removal's title names, in the person's inbox, with the columns a client reads. */
const removedNotices = async (who) => (await db.query(
  `SELECT id, title, body, type::text AS type, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system, read FROM notifications
    WHERE account_id = $1 AND title = $2 ORDER BY created_at, id`, [who, TITLE])).rows;
const record = async (who) => (await db.query(
  `SELECT account_id, action, reason, until, by_id, conflicts, at FROM account_moderation WHERE account_id = $1 ORDER BY at, id`, [who])).rows;
/** Every notice of the database, counted by who holds it: the set told, as a map. */
const inboxCounts = async () => Object.fromEntries((await db.query(`SELECT account_id, count(*)::int AS n FROM notifications GROUP BY 1`)).rows.map((r) => [r.account_id, r.n]));
const outboxCounts = async () => Object.fromEntries((await db.query(`SELECT event_type, count(*)::int AS n FROM outbox GROUP BY 1`)).rows.map((r) => [r.event_type, r.n]));
const difference = (before, after) => {
  const out = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) if ((after[k] ?? 0) !== (before[k] ?? 0)) out[k] = (after[k] ?? 0) - (before[k] ?? 0);
  return out;
};
// ---- the ties the old bar read: the moderator reported them, and dealt with them (a job). Each is made for EVERY moderator, so no «other moderator» is free of them. ----
const reportOn = (M, X) => db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'بلاغ')`, [M, X]);
const requestOf = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, status, published_at) VALUES ($1, $2, 'open', now()) RETURNING id`, [customer, `req-${process.pid}-${++seq}`])).rows[0].id;
const jobWith = async (M, X) => (await db.query(
  `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3) RETURNING id`, [await requestOf(M), M, X])).rows[0].id;
const related = async (a, b) => (await db.query('SELECT accounts_related($1, $2) AS v', [a, b])).rows[0].v;

// ======================================================================================================================================
describe('R  a verified account is removed by another moderator, tied or not: the request, the account, the marks that stay, the directory', () => {
  test('tied to the person in two ways, with EVERY moderator tied: the request is rejected and decided by him, the account follows, Nafath and the profile stay, the directory says so', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const X = await verified(M2);
    for (const M of [M1, M2]) { await reportOn(M, X); await jobWith(M, X); }   // the wrong-pick fixture: a tie to every moderator, so no «other moderator» is free of one
    assert.deepEqual([await related(M1, X), await related(M2, X)], [true, true], 'CONTROL: the old bar would have refused each of them');
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING', [X]);
    await db.query(`UPDATE accounts SET nafath_verified_at = now() - interval '2 days' WHERE id = $1`, [X]);
    const before = await mirror(X);
    assert.deepEqual([before.status, (await request(X)).status, (await request(X)).decided_by], ['verified', 'verified', M2], 'CONTROL: the badge stands before it is removed');
    assert.ok(before.verified_at, 'CONTROL: the badge is dated');
    assert.equal((await db.query('SELECT verification_status::text AS v FROM contractor_directory WHERE id = $1', [X])).rows[0].v, 'verified', 'CONTROL: the directory shows it');

    await remove(M1, X, 'انتهت صلاحية الوثيقة');

    const r = await request(X);
    assert.deepEqual([r.status, r.decided_by, r.note], ['rejected', M1, NOTE('انتهت صلاحية الوثيقة')]);
    assert.ok(r.decided_at, 'the removal is dated');
    const m = await mirror(X);
    assert.deepEqual([m.status, m.note, m.verified_at], ['rejected', NOTE('انتهت صلاحية الوثيقة'), null], 'the badge trigger moved the account in the same transaction');
    assert.deepEqual(m.nafath_verified_at, before.nafath_verified_at, 'the removal touched «نفاذ»');
    assert.equal((await db.query('SELECT verification_status::text AS v FROM contractor_directory WHERE id = $1', [X])).rows[0].v, 'rejected', 'the directory still shows the seal');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_profiles WHERE account_id = $1', [X])).rows[0].n, 1, 'the profile went');
  });

  test('the reason is trimmed by the clients\' trim (a blank is no reason), kept whole up to 300, and cut at a word with «…» past it; the note and the notice hold well under their 500', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    // A blank in every spelling both clients trim: spaces, a tab, a no-break space and a newline: no reason, and the default sentence alone.
    for (const blank of [null, '', '   ', '\t  \n']) {
      const X = await verified(N);
      await remove(M, X, blank);
      assert.equal((await request(X)).note, NOTE(null), `blank ${JSON.stringify(blank)}`);
      assert.deepEqual((await removedNotices(X)).map((n) => n.body), [BODY(null)]);
    }
    // Trimmed at both ends, and kept whole at exactly 300 code points.
    const X = await verified(N);
    const word = 'وثيقة ';
    const exact = word.repeat(50).trim().padEnd(300, 'ا').slice(0, 300);
    assert.equal(Array.from(exact).length, 300);
    await remove(M, X, `  ${exact}  `);
    assert.equal((await request(X)).note, NOTE(exact), 'a reason of 300 was cut');
    // Past 300 it is cut at a word, with the mark: 301 code points at most, and well under 500 in the note and the body.
    const Y = await verified(N);
    const long = Array.from({ length: 120 }, (_, i) => `سبب${i}`).join(' ');
    assert.ok(Array.from(long).length > 500, 'CONTROL: the fixture is long');
    await remove(M, Y, long);
    const note = (await request(Y)).note;
    const quoted = note.slice(note.indexOf('«') + 1, note.lastIndexOf('»'));
    assert.ok(Array.from(quoted).length <= 301 && quoted.endsWith('…'), `the reason was not cut at 300 with the mark: ${Array.from(quoted).length}`);
    assert.ok(quoted.startsWith('سبب0 سبب1 سبب2'), 'the cut kept the beginning');
    assert.ok(note.length < 500 && (await removedNotices(Y))[0].body.length < 500);
  });
});

describe('N  the person is told, once, in his inbox, in the words; nobody else is', () => {
  test('ONE notice: type moderation, opens «حسابي», no target, the system\'s, unread, with the words of the title and of the body, and ONE push queued with it', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const X = await verified(M2);
    await remove(M1, X, 'انتهت صلاحية الوثيقة');
    const got = await removedNotices(X);
    assert.equal(got.length, 1, 'the person was told once');
    const n = got[0];
    assert.equal(n.title, TITLE);
    assert.equal(n.body, BODY('انتهت صلاحية الوثيقة'));
    assert.deepEqual([n.type, n.opens, n.target_type, n.target_id, n.actor_id, n.by_system, n.read], ['moderation', 'account', null, null, null, true, false]);
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM outbox WHERE event_type = 'notification.created' AND aggregate_id = $1`, [String(n.id)])).rows[0].n, 1, 'the push was not queued with the notice');
  });

  test('with no reason (an API caller only) the body is the shorter one, with the promise to send again', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const X = await verified(M2);
    await remove(M1, X);
    assert.deepEqual((await removedNotices(X)).map((n) => n.body), [BODY(null)]);
    assert.equal(BODY(null), 'تمت إزالة توثيق حسابك بعد المراجعة. يمكنك إرسال طلب توثيق جديد من «حسابي».');
  });

  test('NOBODY ELSE: the moderator who acted, the other moderator, the owner (a platform account), a bystander contractor, a customer and an unrelated verified person hold exactly what they held; the set told is the person', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const owner = await account('المالك', { is_platform: true });
    const bystander = await verified(M2, 'مقاول آخر'), customer = await account('عميل');
    const X = await verified(M2);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [X, bystander]);
    const inboxBefore = await inboxCounts(), outboxBefore = await outboxCounts();
    await remove(M1, X, 'انتهت صلاحية الوثيقة');
    assert.deepEqual(difference(inboxBefore, await inboxCounts()), { [X]: 1 }, 'the only inbox that changed is the person\'s, by one');
    for (const who of [M1, M2, owner, bystander, customer]) assert.equal((await inboxCounts())[who] ?? 0, inboxBefore[who] ?? 0, 'somebody else was told');
    assert.deepEqual(difference(outboxBefore, await outboxCounts()), { 'notification.created': 1 }, 'the removal queued anything but the one push');
    assert.equal(await badge(bystander), 'verified', 'the removal touched another person\'s badge');
  });
});

describe('P  his own badge is refused to him; another moderator removes it', () => {
  test('verification_party, before anything is read: the request, the account, the record and the inbox are as they were; another moderator removes it', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    await ask(M); await give(N, M);
    await db.query('DELETE FROM notifications WHERE account_id = $1', [M]);
    const before = [await request(M), await mirror(M), await record(M), await removedNotices(M)];
    assert.deepEqual(await refusalOf(() => remove(M, M, 'x')), PARTY);
    assert.deepEqual([await request(M), await mirror(M), await record(M), await removedNotices(M)], before, 'a refused removal wrote something');
    assert.equal(await badge(M), 'verified', 'CONTROL: his badge stands');
    // The party line is the same for a moderator who has a tie to nobody and for the only other moderator: another moderator removes it, and the person, who is a moderator, is told.
    await remove(N, M, 'انتهت صلاحية الوثيقة');
    assert.deepEqual([await badge(M), (await request(M)).decided_by], ['rejected', N]);
    assert.deepEqual((await removedNotices(M)).map((n) => n.body), [BODY('انتهت صلاحية الوثيقة')]);
    assert.deepEqual(await removedNotices(N), [], 'the moderator who acted was told');
  });

  test('the party line comes before the lookups: his own account with a request still pending, and with no request at all, say party and not «not verified» or «missing»; a NULL account is nobody\'s own', async () => {
    await world();
    const M = await moderator();
    assert.deepEqual(await refusalOf(() => remove(M, M, null, 1)), PARTY, 'order: the party line precedes verification_missing (he has no request)');
    await ask(M);
    assert.deepEqual(await refusalOf(() => remove(M, M)), PARTY, 'order: the party line precedes verification_not_verified (his request is pending)');
    // CONTROL: the same two calls about SOMEBODY ELSE answer by the later lines, so the order above is the party line's and not a wrong fixture.
    const Y = await account('بلا طلب');
    assert.equal((await refusalOf(() => remove(M, Y, null, 1))).constraint, 'verification_missing');
    const X = await account('مقاول'); await ask(X);
    assert.deepEqual(await refusalOf(() => remove(M, X)), NOT_VERIFIED);
    assert.equal((await refusalOf(() => asMod(M, (c) => c.query('SELECT verification_remove(NULL::uuid, 1)')))).constraint, 'verification_missing', 'a NULL account is nobody\'s own');
  });
});

describe('G  the state guard and the other refusals, in their order; a refusal writes nothing and tells nobody', () => {
  const untouched = async (who) => [await request(who), await mirror(who), await record(who), await removedNotices(who)];

  test('a request that is PENDING, or REJECTED (a badge already removed), is not removed: not_verified, and a second removal tells nobody a second time', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const P = await account('مقاول'); await ask(P);
    const before = await untouched(P);
    assert.deepEqual(await refusalOf(() => remove(M, P)), NOT_VERIFIED, 'pending');
    assert.deepEqual(await untouched(P), before);
    const X = await verified(N);
    await remove(M, X, 'انتهت صلاحية الوثيقة');
    const afterFirst = await untouched(X);
    assert.deepEqual(await refusalOf(() => remove(N, X, 'سبب آخر')), NOT_VERIFIED, 'rejected: the badge is already gone');
    assert.deepEqual(await untouched(X), afterFirst, 'the second removal wrote something');
    assert.equal((await removedNotices(X)).length, 1, 'the person was told twice');
    assert.equal((await record(X)).length, 1, 'the record holds a removal that did not happen');
  });

  test('the REQUEST\'s own state decides too: an account that says verified over a LATEST request that is pending (a legacy mark) is not removed, and the same account with a verified request is', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await account('مقاول قديم'); await ask(X);                                 // the latest request is pending
    await db.query(`UPDATE accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`, [X]);   // a badge the account holds with no request that gave it
    assert.deepEqual([await badge(X), (await request(X)).status], ['verified', 'pending'], 'CONTROL: the account says verified over a request that is pending');
    const before = await untouched(X);
    assert.deepEqual(await refusalOf(() => remove(M, X)), NOT_VERIFIED, 'a pending request was removed as if it were a badge that stands');
    assert.deepEqual(await untouched(X), before, 'a refused removal wrote something');
    assert.deepEqual([(await removedNotices(X)).length, (await record(X)).length], [0, 0]);
    // CONTROL (the wrong-pick fixture's twin): the same account with its request given by the verdict door IS removed, so the refusal above is the request's state and not the fixture.
    await give(N, X);
    await db.query('DELETE FROM notifications WHERE account_id = $1', [X]);
    await remove(M, X, 'انتهت صلاحية الوثيقة');
    assert.deepEqual([(await request(X)).status, await badge(X), (await removedNotices(X)).length], ['rejected', 'rejected', 1]);
  });

  test('a REFUSED request (0524\'s door) is not a badge: removing it says not_verified, and the person is not told a removal on top of the refusal', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await account('مقاول'); await ask(X);
    await asMod(N, (c) => c.query(`SELECT verification_decide($1, 1, 'rejected'::verification_status, 'الصورة غير واضحة')`, [X]));
    assert.deepEqual(await refusalOf(() => remove(M, X)), NOT_VERIFIED);
    assert.deepEqual(await removedNotices(X), []);
  });

  test('the account\'s OWN badge decides too: a request that still says verified over an account the rename un-verified is not removed, and nobody is told «removed» for a badge that was gone', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await verified(N);
    await db.query('UPDATE accounts SET name = $2 WHERE id = $1', [X, 'اسم جديد للمقاول']);      // the rename (0110 decision Y, 0357) takes the account's badge and leaves the request row alone
    assert.deepEqual([await badge(X), (await request(X)).status], ['unverified', 'verified'], 'CONTROL: the request still says verified over an account that no longer does');
    const before = await untouched(X);
    assert.deepEqual(await refusalOf(() => remove(M, X)), NOT_VERIFIED);
    assert.deepEqual(await untouched(X), before);
    assert.deepEqual(await removedNotices(X), []);
  });

  test('a NO request, a replaced submission and a NULL submission each say their own, and the replaced one comes before the state', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const gone = await account('بلا طلب');
    assert.equal((await refusalOf(() => remove(M, gone, null, 1))).constraint, 'verification_missing');
    const X = await verified(N);
    const seen = await submissionsOf(X);
    // He read submission `seen`; the person sent a new one meanwhile: the request is pending now AND the submission is replaced, and the door says the later of the two to say first.
    await db.query('UPDATE verification_requests SET submitted_at = now() WHERE account_id = $1', [X]);
    assert.ok((await submissionsOf(X)) > seen, 'CONTROL: the submission moved');
    assert.equal((await request(X)).status, 'pending', 'CONTROL: so did the state');
    assert.deepEqual(await refusalOf(() => remove(M, X, null, seen)), { code: '23514', constraint: 'verification_replaced' }, 'the replaced line precedes the state line');
    assert.deepEqual(await refusalOf(() => remove(M, X)), NOT_VERIFIED, 'CONTROL: on the submission it holds now it is the state that refuses');
    assert.deepEqual(await refusalOf(() => asMod(M, (c) => c.query('SELECT verification_remove($1, NULL::int)', [X]))), { code: '22023', constraint: 'verdict_submission' });
    assert.deepEqual([(await removedNotices(X)).length, (await record(X)).length], [0, 0], 'a refusal wrote something');
  });

  test('a moderator who has not stepped up, and a person who is no moderator, are refused by name FIRST, on his own badge or another\'s, whatever the rest', async () => {
    await world();
    const M = await moderator(), N = await moderator(), stranger = await account('عميل');
    const X = await verified(N);
    await ask(M); await give(N, M);
    sessionOf.delete(M);                                           // no session named: app_is_moderator() is false
    for (const who of [X, M]) {
      assert.equal((await refusalOf(() => remove(M, who))).constraint, 'moderator_elevated', who === M ? 'his own, before the party line' : 'another\'s');
    }
    assert.equal((await refusalOf(() => remove(stranger, X))).constraint, 'moderator_elevated', 'a person who is not a moderator');
    assert.equal((await refusalOf(() => asMod(null, (c) => c.query('SELECT verification_remove($1, 1)', [X])))).constraint, 'moderator_elevated', 'nobody signed in');
    assert.deepEqual([await badge(X), await badge(M), (await removedNotices(X)).length, (await record(X)).length], ['verified', 'verified', 0, 0]);
  });
});

describe('S  a suspended person is removed and told; a deleted one is removed and told nothing', () => {
  test('a SUSPENDED account stays on the list of badges and is removed, and the person is told (nothing blocks a notice to a suspended account)', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await verified(N);
    await db.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '3 days' WHERE id = $1`, [X]);
    const before = await inboxCounts();
    await remove(M, X, 'انتهت صلاحية الوثيقة');
    assert.equal(await badge(X), 'rejected');
    assert.deepEqual(difference(before, await inboxCounts()), { [X]: 1 });
    assert.deepEqual((await removedNotices(X)).map((n) => n.body), [BODY('انتهت صلاحية الوثيقة')]);
  });

  test('a DELETED account: the removal happens and is on the record, and nobody is told (notifications_skip_deleted), the moderators and the owner least of all', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const owner = await account('المالك', { is_platform: true });
    const X = await verified(N);
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [X]);
    const before = await inboxCounts(), outboxBefore = await outboxCounts();
    await remove(M, X, 'انتهت صلاحية الوثيقة');
    assert.deepEqual([(await request(X)).status, (await request(X)).decided_by], ['rejected', M], 'the removal did not happen');
    assert.equal((await record(X)).length, 1, 'the record of a removal that happened is missing');
    assert.deepEqual(difference(before, await inboxCounts()), {}, 'somebody was told of the removal of a deleted account');
    assert.deepEqual(difference(outboxBefore, await outboxCounts()), {}, 'a push was queued');
    assert.equal((await inboxCounts())[owner] ?? 0, before[owner] ?? 0);
  });
});

describe('X  two moderators race on one badge: ONE wins, the person has ONE notice', () => {
  test('both pass the submission they read, an owner connection holds the request row and releases them together: one removes, the other is refused not_verified, the person holds one notice and the record one row', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), N = await moderator();
    const X = await verified(N);
    const seen = await submissionsOf(X);
    const hold = new pg.Client({ connectionString: OWNER_URL }), c1 = new pg.Client({ connectionString: APP_URL }), c2 = new pg.Client({ connectionString: APP_URL });
    const clients = [hold, c1, c2];
    try {
      for (const c of clients) { await c.connect(); await bounded(c); }
      const pids = [];
      for (const c of [c1, c2]) pids.push((await c.query('SELECT pg_backend_pid() AS p')).rows[0].p);   // asked BEFORE the call that waits: a client runs one statement at a time
      await hold.query('BEGIN');
      await hold.query('SELECT 1 FROM verification_requests WHERE account_id = $1 FOR UPDATE', [X]);
      // THE WAITERS ARE THE CALLS THEMSELVES (not a probe that happens to wait): each is the door, in its own transaction, committed when it succeeds.
      const press = async (c, mod) => {
        await c.query('BEGIN');
        try {
          await c.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`, [mod, sessionOf.get(mod)]);
          await c.query('SELECT verification_remove($1, $2, $3)', [X, seen, 'انتهت صلاحية الوثيقة']);
          await c.query('COMMIT');
          return 'removed';
        } catch (e) { await c.query('ROLLBACK').catch(() => {}); return { code: e.code, constraint: e.constraint ?? null }; }
      };
      const going = [press(c1, M1), press(c2, M2)];
      let queued = 0;
      for (let i = 0; i < 150 && queued < 2; i++) {
        await new Promise((r) => setTimeout(r, 40));
        queued = (await db.query('SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE NOT granted AND pid = ANY($1)', [pids])).rows[0].n;
      }
      assert.equal(queued, 2, 'both calls queued behind the held request row');
      // THE LOCK ORDER IS THE REQUEST ROW, THEN THE ACCOUNT ROW (delta2 LOW-A; the migration's header says «so the pair cannot deadlock»). Both calls are queued at the REQUEST, so neither has
      // reached the account: its row is free to a writer of it. A badge read moved above the request lock would hold X's account here (the first call takes it and waits at the request, the second
      // queues behind it), the reverse of `verification_decide` (request, then the account through the foreign key and the badge trigger): 40P01 for a moderator pressing a verdict beside it.
      await db.query('BEGIN');
      let accountHeld;
      try { accountHeld = await refusalOf(() => db.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE NOWAIT', [X])); } finally { await db.query('ROLLBACK'); }
      assert.equal(accountHeld, null, 'while both removals wait at the request row, the account\'s row is already held: the badge is read before the request is locked (the order is request, then account)');
      await hold.query('COMMIT');
      const outcomes = await Promise.all(going);
      assert.deepEqual(outcomes.filter((o) => o === 'removed').length, 1, `exactly one removal won: ${JSON.stringify(outcomes)}`);
      assert.deepEqual(outcomes.find((o) => o !== 'removed'), NOT_VERIFIED, 'the loser is refused by the state guard, not by a deadlock or a replaced submission');
    } finally {
      await hold.query('ROLLBACK').catch(() => {});
      for (const c of clients) await c.end().catch(() => {});                    // the request connections close BEFORE the cleanup below reads anything
    }
    assert.equal((await removedNotices(X)).length, 1, 'the person was told by both');
    assert.equal((await record(X)).length, 1, 'the record holds both');
    assert.deepEqual([await badge(X), (await request(X)).status], ['rejected', 'rejected']);
  });
});

describe('T  a rename that commits while a removal waits: the removal is refused, and nobody is told «removed» for a badge the rename had taken (delta LOW-1)', () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * THE CONTRACTOR'S RENAME (an owner connection: its BEFORE UPDATE trigger, 0110 decision Y, takes the account's badge inside the open transaction and leaves the request row `verified`)
   * and THE MODERATOR'S REMOVAL (the app's login on a live elevation, the door itself, committed when it succeeds), on two connections.
   * `renameFirst`: the rename commits BEFORE the removal starts (the control). Otherwise the removal starts while the rename is OPEN, is seen queued in `pg_locks`, and the rename commits.
   * Returns the door's answer and, for the race, the waiter as `pg_locks` shows it.
   */
  async function renameAndRemove(X, M, { renameFirst }) {
    const renamer = new pg.Client({ connectionString: OWNER_URL }), presser = new pg.Client({ connectionString: APP_URL });
    const clients = [renamer, presser];
    const seen = await submissionsOf(X);
    try {
      for (const c of clients) { await c.connect(); await bounded(c); }
      // The pids are asked BEFORE the call that waits: a client runs one statement at a time, so a pid asked after it would queue behind it.
      const pressPid = (await presser.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const renamePid = (await renamer.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      await renamer.query('BEGIN');
      await renamer.query('UPDATE accounts SET name = $2 WHERE id = $1', [X, 'مقاول باسم جديد']);
      assert.equal((await renamer.query('SELECT verification_status::text AS s FROM accounts WHERE id = $1', [X])).rows[0].s, 'unverified',
        'CONTROL: inside the open rename the badge is already gone, and the request still says verified');
      // THE WAITER IS THE CALL ITSELF: the door, in its own transaction.
      const press = async () => {
        await presser.query('BEGIN');
        try {
          await presser.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`, [M, sessionOf.get(M)]);
          await presser.query('SELECT verification_remove($1, $2, $3)', [X, seen, 'سبب الإزالة في السباق']);
          await presser.query('COMMIT');
          return 'removed';
        } catch (e) { await presser.query('ROLLBACK').catch(() => {}); return { code: e.code, constraint: e.constraint ?? null }; }
      };
      if (renameFirst) {
        await renamer.query('COMMIT');
        return { answer: await press(), waiting: null };
      }
      let answer;
      const going = press().then((a) => { answer = a; return a; });
      let waiting = null;
      for (let i = 0; i < 150 && !waiting && answer === undefined; i++) {
        await sleep(40);
        waiting = (await db.query(
          `SELECT l.locktype, l.mode, pg_blocking_pids(l.pid) AS blocked_by,
                  (SELECT string_agg(DISTINCT t.relation::regclass::text, ',') FROM pg_locks t WHERE t.pid = l.pid AND t.locktype = 'tuple' AND t.granted) AS tuple_on
             FROM pg_locks l WHERE l.pid = $1 AND NOT l.granted`, [pressPid])).rows[0] ?? null;
      }
      assert.ok(waiting, `the removal never queued behind the open rename; it answered ${JSON.stringify(answer)}`);
      await renamer.query('COMMIT');
      return { answer: await going, waiting: { ...waiting, renamePid } };
    } finally {
      await renamer.query('ROLLBACK').catch(() => {});
      for (const c of clients) await c.end().catch(() => {});                      // the connections close BEFORE anything below reads
    }
  }

  /** What «refused, and nobody told» means for the person X after the rename: the badge is gone on the account, the request is as the moderator read it, nothing is recorded, no one holds a notice that was not there. */
  async function assertRefusedAndSilent(X, answer, requestBefore, inboxBefore) {
    assert.deepEqual(answer, NOT_VERIFIED, `the removal was not refused by the state guard: ${JSON.stringify(answer)}`);
    assert.deepEqual(await mirror(X), { status: 'unverified', note: '', verified_at: null, nafath_verified_at: null }, 'the account is `unverified` with no removal note: the rename\'s state, not `rejected`');
    assert.deepEqual(await request(X), requestBefore, 'the request is as the moderator read it: still `verified`, not `rejected`, not decided by him');
    assert.deepEqual(await removedNotices(X), [], 'the person was told «تمت إزالة توثيق حسابك» for a badge he no longer had');
    assert.deepEqual(await record(X), [], 'the record holds a removal that did not happen');
    assert.deepEqual(difference(inboxBefore, await inboxCounts()), {}, 'somebody was told something');
  }

  test('THE RACE: the rename is open, the removal read the badge and waits at the ACCOUNT\'s row (seen in pg_locks, blocked by the rename), the rename commits: verification_not_verified, the account stays `unverified`, nobody is told, nothing is recorded', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await verified(N);
    const requestBefore = await request(X), inboxBefore = await inboxCounts();
    const { answer, waiting } = await renameAndRemove(X, M, { renameFirst: false });
    assert.equal(waiting.locktype, 'transactionid', 'the removal waits on a transaction, as a row lock does');
    assert.deepEqual(waiting.blocked_by, [waiting.renamePid], 'and the one it waits for is the rename');
    assert.equal(waiting.tuple_on, 'accounts', 'at the account\'s row (its tuple lock is on accounts), not at the request\'s: the request row is the removal\'s own');
    await assertRefusedAndSilent(X, answer, requestBefore, inboxBefore);
  });

  test('THE CONTROL: the rename committed FIRST, then the removal: refused the same way, with the same silence', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await verified(N);
    const requestBefore = await request(X), inboxBefore = await inboxCounts();
    const { answer, waiting } = await renameAndRemove(X, M, { renameFirst: true });
    assert.equal(waiting, null, 'nothing to wait for: the rename was over');
    await assertRefusedAndSilent(X, answer, requestBefore, inboxBefore);
  });

  test('THE LOCK IS THE LIGHT ONE (never FOR UPDATE, 0412): while a removal is open, a writer that only points at the account (a notice to him takes FOR KEY SHARE on his row) is not held up, and a writer of his row is, which is what the removal needs', async () => {
    await world();
    const M = await moderator(), N = await moderator();
    const X = await verified(N);
    const seen = await submissionsOf(X);
    const probe = new pg.Client({ connectionString: OWNER_URL });
    const ask = async (mode) => {
      await probe.query('BEGIN');
      try { return await refusalOf(() => probe.query(`SELECT 1 FROM accounts WHERE id = $1 FOR ${mode} NOWAIT`, [X])); } finally { await probe.query('ROLLBACK'); }
    };
    try {
      await probe.connect(); await bounded(probe);
      assert.equal(await ask('NO KEY UPDATE'), null, 'CONTROL: with no removal open the row is free');
      await asMod(M, async (c) => {
        await c.query('SELECT verification_remove($1, $2, $3)', [X, seen, 'سبب الإزالة']);     // the whole door, not yet committed
        assert.equal(await ask('KEY SHARE'), null, 'the removal holds the account\'s row in a mode that holds up a notice to him (FOR UPDATE, not FOR NO KEY UPDATE)');
        assert.deepEqual(await ask('NO KEY UPDATE'), { code: '55P03', constraint: null }, 'CONTROL: the removal does hold the row, in the mode that excludes another writer of it');
      }, { commit: false });
    } finally {
      await probe.end().catch(() => {});
    }
  });
});

describe('Q  the person asks again at once, and every live moderator is told on its own', () => {
  test('after a removal the person sends a new request through the door: pending, one more submission, the old note and decider cleared, and each live moderator (not a revoked one) holds ONE «أُعيد إرساله»', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), gone = await moderator();
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [gone]);
    const X = await account('مقاول');
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [X]);
    await ask(X); await give(M2, X);
    const seenBefore = await submissionsOf(X);
    await remove(M1, X, 'انتهت صلاحية الوثيقة');
    assert.equal((await request(X)).decided_by, M1, 'CONTROL: the removal wrote its decider, which is what makes the next ask a return');
    const backs = async (who) => (await db.query(`SELECT body FROM notifications WHERE account_id = $1 AND title = $2`, [who, BACK])).rows;
    assert.deepEqual([(await backs(M1)).length, (await backs(M2)).length], [0, 0], 'CONTROL: nobody holds a return notice before the ask');

    // The person asks again, as the contractor, through the door the app calls (a completed upload is its fixture).
    const upload = (await db.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
       VALUES ($1, 'verification_doc', $2, 'application/pdf', 2048, now()) RETURNING id`, [X, `verification/${X}/${randomUUID()}.pdf`])).rows[0].id;
    const out = await asMod(X, (c) => c.query(`SELECT * FROM verification_submit('commercialRegistration', '2020202020', $1)`, [upload]));
    assert.equal(out.rows[0].outcome, 'submitted', 'a removed person may ask at once');
    const r = await request(X);
    assert.deepEqual([r.status, r.note, r.decided_by, r.submissions], ['pending', 'تم استلام طلبك وهو قيد المراجعة', null, seenBefore + 1], 'the removal\'s note or decider survived the new ask');
    assert.equal(await badge(X), 'pending', 'the account follows the new ask');
    assert.equal((await backs(M1)).length, 1, 'the moderator who removed it was not told of the return');
    assert.equal((await backs(M2)).length, 1, 'the other moderator was not told of the return');
    assert.equal((await backs(gone)).length, 0, 'a revoked moderator was told');
    assert.equal((await backs(X)).length, 0, 'the person was told of his own ask');
  });
});

describe('L  the record: one row per removal, the widened vocabulary, correct for NULL', () => {
  test('one row per removal: the account, the caller, the words the person was told, no end date, no conflict arm, the time; a second badge removed later is a second row, and a refusal is none', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator();
    const X = await verified(M2);
    const t0 = Date.now();
    await remove(M1, X, 'انتهت صلاحية الوثيقة');
    const [row] = await record(X);
    assert.deepEqual([row.account_id, row.action, row.reason, row.until, row.by_id, row.conflicts], [X, 'unverify', NOTE('انتهت صلاحية الوثيقة'), null, M1, []]);
    assert.ok(Math.abs(row.at.getTime() - t0) < 60_000, 'the row is dated now');
    // A second badge, given and taken again, is a second row beside the first (append-only).
    await ask(X); await give(M2, X);
    await remove(M2, X);
    assert.deepEqual((await record(X)).map((r) => [r.by_id, r.reason]), [[M1, NOTE('انتهت صلاحية الوثيقة')], [M2, NOTE(null)]]);
    // A refused removal writes no row.
    await refusalOf(() => remove(M1, X));
    assert.equal((await record(X)).length, 2);
    // The removal of a badge for a tied moderator is a plain row: no tie is recorded as a conflict (the owner: whatever ties).
    const T = await verified(M2);
    await reportOn(M1, T);
    await remove(M1, T);
    assert.deepEqual((await record(T)).map((r) => r.conflicts), [[]]);
  });

  test('the vocabulary: suspend, unsuspend and unverify are words of the record; any other, and a NULL, are not; an end date belongs to a suspension alone', async () => {
    await world();
    const M = await moderator(), X = await account('مقاول');
    const put = (action, until = null) => db.query(
      `INSERT INTO account_moderation (account_id, action, reason, until, by_id) VALUES ($1, $2, 'سبب كافٍ', $3, $4)`, [X, action, until, M]);
    for (const action of ['suspend', 'unsuspend', 'unverify']) await put(action);
    assert.equal((await record(X)).length, 3, 'a word of the record was refused');
    assert.equal((await refusalOf(() => put('bogus'))).constraint, 'account_moderation_action_check');
    assert.equal((await refusalOf(() => put('Unverify'))).constraint, 'account_moderation_action_check', 'a spelling that is not the word');
    assert.equal((await refusalOf(() => put('unverify', new Date(Date.now() + 86_400_000)))).constraint, 'account_moderation_check', 'an end date on a removal');
    assert.equal((await refusalOf(() => put(null))).code, '23502', 'the column refuses an absent action');
    // THE CHECK IS NULL-SAFE ON ITS OWN, not only because the column says NOT NULL: with the column's constraint lifted (in a transaction that is rolled back), the CHECK still refuses NULL.
    await db.query('BEGIN');
    try {
      await db.query('ALTER TABLE account_moderation ALTER COLUMN action DROP NOT NULL');
      const e = await refusalOf(() => db.query(`INSERT INTO account_moderation (account_id, action, reason, by_id) VALUES ($1, NULL, 'سبب كافٍ', $2)`, [X, M]));
      assert.deepEqual(e, { code: '23514', constraint: 'account_moderation_action_check' }, 'a NULL action passed the CHECK');
    } finally { await db.query('ROLLBACK'); }
    assert.equal((await db.query(`SELECT attnotnull FROM pg_attribute WHERE attrelid = 'account_moderation'::regclass AND attname = 'action'`)).rows[0].attnotnull, true, 'CONTROL: the rolled-back change did not leak');
    const def = (await db.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'account_moderation'::regclass AND conname = 'account_moderation_action_check'`)).rows[0].d;
    assert.ok(/action IS NOT NULL/.test(def), `the CHECK does not say NULL on its own: ${def}`);
  });

  test('the census (app_write_surface) names the three doors that append to the record and says the app itself writes nothing to it; the three are exactly the definers that insert there (delta NIT-1)', async () => {
    const { rows } = await db.query(`SELECT ins, upd, del, why FROM app_write_surface WHERE table_name = 'account_moderation'`);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].ins, rows[0].upd, rows[0].del], [false, false, false], 'the app writes nothing to the record, whoever the doors are');
    const doors = ['account_suspend', 'account_unsuspend', 'verification_remove'];
    for (const door of doors) assert.ok(rows[0].why.includes(door), `the census does not name ${door}: «${rows[0].why}»`);
    // The sentence is true: the definers whose body inserts into the record are these three and no other (a fourth must be named in the census, here and there).
    const writers = (await db.query(
      `SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc ~* 'insert\\s+into\\s+(public\\.)?account_moderation' ORDER BY 1`)).rows.map((r) => r.proname);
    assert.deepEqual(writers, doors, 'the definers that insert into account_moderation are not the three the census names');
  });
});

// ======================================================================================================================================
describe('M  file against file, grants, volatility', () => {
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

  test('the file defines exactly one function, verification_remove, and not verification_decide, the card\'s question, the alerts or the sweep; the installed text is the file\'s', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]).sort();
    assert.deepEqual(defined, ['verification_remove']);
    const last = lastDefinition('verification_decide', FILES);
    // 0564 restates verification_decide to send every removal HERE (it refuses «rejected» on a verified request); nothing else may.
    assert.ok(last.file.startsWith('0524_') || last.file.startsWith('0564_'), `verification_decide was redefined after 0524: ${last.file}`);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'verification_remove' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one verification_remove is installed');
    assert.equal(rows[0].prosrc, bodies(FILE, 'verification_remove')[0], 'the installed text is not the migration\'s');
    // The words of the door are not 0524's: the removal is not said as a refusal of a request.
    assert.ok(!rows[0].prosrc.includes('لم يتم قبول'), 'the removal speaks as a refusal');
  });

  test('who may call it: the app alone; the worker, the read-only role and everybody else are refused by Postgres itself; a definer of the owner with a pinned search path, VOLATILE', async () => {
    const { rows } = await db.query(
      `SELECT p.prosecdef AS definer, p.proconfig AS cfg, p.provolatile AS vol, pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'verification_remove'`);
    assert.deepEqual(rows, [{ definer: true, cfg: ['search_path=public'], vol: 'v', owner: 'mokawlon_owner', app: true, worker: false, ro: false, anyone: false }]);
    for (const [name, client] of [['worker', worker], ['ro', ro]]) {
      await client.query('BEGIN');
      try { await assert.rejects(() => client.query('SELECT verification_remove($1, 1)', [randomUUID()]), (e) => e.code === '42501', name); } finally { await client.query('ROLLBACK'); }
    }
  });
});
