// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0536_a_report_press_that_asks_a_takedown_is_the_same_only_when_the_report_took_one_down.sql` (pathwalk, pwR5-Q3aN1).
//
// THE FINDING (the Opus review of Q3-a, N-1). 0535's `same` for a REPORT compared the status and the decider only. So moderator A resolves report R WITHOUT a takedown, then presses «resolve» again on the stale
// screen WITH `takedown: true` and `seenStatus: 'pending'`: the helper said `same`, core skipped the door, the route answered 200 `tookDown: false`, nothing was written and the listing stayed live. The same press
// without `seenStatus` took it down. THE RULE (the lead's, 6 Dec 2026): when a report press asks a takedown (`p_action = 'takedown'`), `same` also needs the report's own `took_down` to be true; otherwise it is
// `changed`. A press that asks NO takedown keeps 0535's answer, whatever `took_down` is.
//   R  the rule, one test per case the brief lists (R1..R8) with the wrong pick beside each, so a test that stays green on the old function is not a test of this
//   Q  the restore paths (FIX ROUND 1, the Opus review SF-1): `took_down` is the report's HISTORY (report_restore never clears it), so the leg reads whether THIS decision hid the content:
//      `took_down AND took_down_at = resolved_at` (the door writes both from one now()). Takedown -> restore -> (reopen -> resolve) is `changed`; a takedown that hid it AGAIN is `same`
//   K  the action is read for the report only: the other kinds (and the complaint) answer what they answer with NULL
//   E  the accepted edge: content ALREADY hidden when the press landed (by someone else, by another report, or by this report's own earlier decision before a reopen) means the door hid nothing
//      in THAT decision, so the pair does not meet and the replay is `changed` (the helper does not read the target table)
//   G  the grants: EXECUTE for the app and nobody else, one overload, the moderator guard
//   W  it writes nothing, with the action asked
//   M  file against file: the 0536 body differs from 0535's in exactly the report branch, the declared flag and the one `same` test; the grants are restated as 0535 has them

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
const FILE = FILES.find((f) => f.endsWith('_a_report_press_that_asks_a_takedown_is_the_same_only_when_the_report_took_one_down.sql'));
const FILE_0535 = FILES.find((f) => f.endsWith('_a_late_press_on_a_queue_item_a_colleague_decided_is_refused_before_it_writes.sql'));

let db, app, worker, ro, riyadh;
const sessionOf = new Map();
let seq = 0;

before(async () => {
  assert.ok(FILE_0535, 'the 0535 migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  for (const c of [db, app, worker, ro]) { await c.connect(); await bounded(c); }
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'")).rows[0];
});
after(async () => { for (const c of [ro, worker, app, db]) await c?.end(); });

/** Every client of this file gives up instead of waiting for ever: a lock a test holds must never hang its own teardown (pwR5-B3's lesson). */
const bounded = (c) => c.query("SET lock_timeout = '20s'; SET statement_timeout = '60s'; SET idle_in_transaction_session_timeout = '90s'");

/** Every case starts from nothing: the moderators are global. */
async function world() {
  await db.query('TRUNCATE accounts, legacy_slugs, complaints, complaint_counters CASCADE');
  sessionOf.clear();
}
// Built, never typed: the prefix is seven digits, so no nine-digit run of a mobile number is written in this file (backend/etl/fixtures/known-numbers.txt).
const PREFIX = '+9665536';
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;
const account = async (name = 'خالد') => (await db.query('INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id', [phone(), name])).rows[0].id;
/** A listed moderator on a live sign-in who has stepped up for an hour: the only caller the helper answers. */
async function moderator() {
  const mod = await account('مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
}
/** `body` as `who` on their elevated sign-in, through the app's own login; committed, or (probe) rolled back. */
async function asMod(who, body, { commit = true, client = app } = {}) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`,
      [who ?? '', (who && sessionOf.get(who)) ?? '']);
    const out = await body(client);
    await client.query(commit ? 'COMMIT' : 'ROLLBACK');
    return out;
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
}
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
/** What the helper says to `who` about `(kind, key)`, asked as production asks (the app's login, a live elevation); rolled back, so a question moves nothing. */
const ask = (who, kind, key, seen, want = null, action = null, note = null) =>
  asMod(who, async (c) => (await c.query('SELECT moderation_state_holds($1,$2,$3,$4,$5,$6) AS v', [kind, key, seen, want, action, note])).rows[0].v, { commit: false });

// ---- a report, and the listing it is about, made the way their owners make them; decided by the real door, never by an UPDATE of the status ----
const photos = async (table, fk, id, n) => { for (let i = 1; i <= n; i++) await db.query(`INSERT INTO ${table} (${fk}, ordinal, url) VALUES ($1, $2, $3)`, [id, i, `https://x/${i}.webp`]); };
async function makeListing(o) {
  await db.query('BEGIN');
  try {
    const id = (await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, city_id, region_id, price)
      VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', $3, $4, 22) RETURNING id`, [o, `l-${process.pid}-${++seq}`, riyadh.id, riyadh.region_id])).rows[0].id;
    await photos('listing_images', 'listing_id', id, 1);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** A pending report of kind «good» about a live listing: a takedown of it is available. */
async function filedReport() {
  const owner = await account('صاحب'), reporter = await account('مبلّغ');
  const listing = await makeListing(owner);
  const id = (await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, content_id, reason, content_summary) VALUES ($1, $2, 'good', $3, 'spam', 'بلاغ') RETURNING id`, [reporter, owner, listing])).rows[0].id;
  return { id, listing, owner };
}
const resolve = (mod, r, takedown, status = 'resolved') =>
  asMod(mod, (c) => c.query('SELECT report_resolve($1, $2::report_status, $3, $4)', [r.id, status, 'تم', takedown]));
const reportRow = async (r) => (await db.query('SELECT status::text AS status, took_down, resolved_by FROM reports WHERE id = $1', [r.id])).rows[0];
const listingLive = async (r) => (await db.query('SELECT deleted_at IS NULL AS live FROM listings WHERE id = $1', [r.listing])).rows[0].live;

// ======================================================================================================================================
describe('R  a report press that asks a takedown is `same` only when the report took one down', () => {
  test('R1: his own resolve WITHOUT a takedown, then the press that adds one from the row he saw (pending): `changed`, never `same` (the old answer, with the listing left live)', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, false);
    assert.deepEqual(await reportRow(r), { status: 'resolved', took_down: false, resolved_by: A }, 'CONTROL: A resolved it and took nothing down');
    assert.equal(await listingLive(r), true, 'CONTROL: the listing is live');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'changed', 'WRONG PICK: `same` here is a press that is answered 200 and writes nothing, with the takedown it asked for never made');
    // The same press, asked from every other row he could have seen: still a stale press.
    assert.equal(await ask(A, 'report', r.id, 'dismissed', 'resolved', 'takedown'), 'changed', 'seen dismissed');
    // CONTROL: the 0535 answer for the same press without the takedown is untouched.
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'same', 'CONTROL: asking no takedown, his own resolve is the same');
  });

  test('R2: his own resolve WITH a takedown (the report took one down), then the same press: `same`', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, true);
    assert.deepEqual(await reportRow(r), { status: 'resolved', took_down: true, resolved_by: A }, 'CONTROL: the takedown happened');
    assert.equal(await listingLive(r), false, 'CONTROL: the listing is hidden');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'same', 'his earlier press landed, takedown and all: its answer was lost');
  });

  test('R3: his own resolve without a takedown, asked again without one: `same` (unchanged)', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, false);
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'same');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null, 'ملاحظة لا تُقرأ للبلاغ'), 'same', 'a note is the complaint\'s, never read for a report');
  });

  test('R4: his own resolve WITH a takedown, asked again WITHOUT one: `same` (unchanged: a press that asks no takedown never needs one)', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, true);
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'same');
  });

  test('R5: a COLLEAGUE\'s resolve with a takedown, the press asked with a takedown: `changed` (the decider leg still binds), and so is the press that asks none', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    const r = await filedReport();
    await resolve(B, r, true);
    assert.deepEqual(await reportRow(r), { status: 'resolved', took_down: true, resolved_by: B }, 'CONTROL: B resolved it and took the content down');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'changed', 'WRONG PICK: a report that took a takedown down is not A\'s takedown');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'changed', 'and the press with no takedown');
    assert.equal(await ask(B, 'report', r.id, 'pending', 'resolved', 'takedown'), 'same', 'CONTROL: for the moderator who decided it, the same press is same');
  });

  test('R6: the row he saw is the row it holds, with or without a takedown made: `holds` (the takedown leg sits after holds)', async () => {
    await world();
    const A = await moderator();
    const r1 = await filedReport();
    assert.equal(await ask(A, 'report', r1.id, 'pending', 'resolved', 'takedown'), 'holds', 'a pending report, the press as he saw it');
    await resolve(A, r1, false);
    assert.equal(await ask(A, 'report', r1.id, 'resolved', 'resolved', 'takedown'), 'holds', 'resolved with nothing taken down, he saw it resolved');
    const r2 = await filedReport();
    await resolve(A, r2, true);
    assert.equal(await ask(A, 'report', r2.id, 'resolved', 'resolved', 'takedown'), 'holds', 'resolved with a takedown, he saw it resolved');
    assert.equal(await ask(A, 'report', r2.id, 'resolved', 'dismissed', 'takedown'), 'holds', 'any wanted status: the seen status decides');
  });

  test('R7: only the exact word `takedown` is a takedown: any other action, the complaint\'s included, reads as no takedown for a report', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, false);
    for (const action of ['underStudy', 'Takedown', 'TAKEDOWN', ' takedown', 'takedown ', '', 'none']) {
      assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', action), 'same', `«${action}» is not the word`);
    }
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'changed', 'CONTROL: the word itself');
  });

  test('R8: a report with no row answers NULL, with the takedown asked or not (core goes on to the door\'s own 404)', async () => {
    await world();
    const A = await moderator();
    assert.equal(await ask(A, 'report', randomUUID(), 'pending', 'resolved', 'takedown'), null);
    assert.equal(await ask(A, 'report', randomUUID(), 'pending', 'resolved', null), null);
  });
});

// ======================================================================================================================================
describe('K  the action is read for the report and the complaint only: another kind answers what it answers with NULL', () => {
  // Each kind: a pending item, how the colleague / the caller decides it, and the status it then holds. Made the way their owners make them (the same inserts the 0535 file uses).
  const MAKE = {
    listing: { moved: 'approved', async make(o) { return makeListing(o); },
      press: (mod, id) => asMod(mod, (c) => c.query('SELECT listing_review($1, $2::moderation_status, NULL, 30)', [id, 'approved'])) },
    property: { moved: 'rejected',
      async make(o) {
        await db.query('BEGIN');
        try {
          const expiry = (await db.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS v`)).rows[0].v;
          const id = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id, price, area, ad_license_number, ad_license_expiry)
            VALUES ($1, $2, 'فيلا للبيع بحي الملقا', 'villa', 'sale', 'sale', $3, $4, 2500000, 400, '7200012345', $5) RETURNING id`,
            [o, `p-${process.pid}-${++seq}`, riyadh.id, riyadh.region_id, expiry])).rows[0].id;
          await photos('property_images', 'property_id', id, 3);
          await db.query('COMMIT');
          return id;
        } catch (e) { await db.query('ROLLBACK'); throw e; }
      },
      press: (mod, id) => asMod(mod, (c) => c.query(`SELECT property_review($1, $2::moderation_status, 'الصور غير واضحة', 30)`, [id, 'rejected'])) },
    ad: { moved: 'approved',
      async make(o) {
        return (await db.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
          VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`, [o, `ad-${process.pid}-${++seq}`, riyadh.id, riyadh.region_id])).rows[0].id;
      },
      press: (mod, id) => asMod(mod, (c) => c.query('SELECT ad_review($1, $2::moderation_status, NULL, 30)', [id, 'approved'])) },
    request: { moved: 'open',
      async make(o) {
        return (await db.query(`INSERT INTO requests (customer_id, slug, details, status, city_id, budget_max)
          VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'pending', $3, 60000) RETURNING id`, [o, `rq-${process.pid}-${++seq}`, riyadh.id])).rows[0].id;
      },
      press: (mod, id) => asMod(mod, (c) => c.query('SELECT request_review($1, $2::request_status, NULL)', [id, 'open'])) },
    verification: { moved: 'verified',
      async make(o) {
        await db.query('INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)', [o, `verification/${o}/cr.jpg`]);
        await db.query('BEGIN');
        try {
          await db.query("SELECT set_config('app.account_id', $1, true)", [o]);
          await db.query(`INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
            VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [o]);
          await db.query('COMMIT');
        } catch (e) { await db.query('ROLLBACK'); throw e; }
        return o;
      },
      press: async (mod, id) => {
        const submissions = (await db.query('SELECT submissions FROM verification_requests WHERE account_id = $1', [id])).rows[0].submissions;
        return asMod(mod, (c) => c.query(`SELECT verification_decide($1, $2, $3::verification_status, NULL)`, [id, submissions, 'verified']));
      } },
  };
  for (const kind of Object.keys(MAKE)) {
    test(`${kind}: with the word «takedown» asked, his own decision is still \`same\`, a colleague's is still \`changed\`, and the row he saw still \`holds\` (the answers with NULL)`, async () => {
      await world();
      const A = await moderator(), B = await moderator();
      const spec = MAKE[kind];
      const id = await spec.make(await account('صاحب'));
      await spec.press(A, id);
      for (const action of [null, 'takedown']) {
        assert.equal(await ask(A, kind, id, 'pending', spec.moved, action), 'same', `his own decision, action ${action}: the report's takedown leg must not reach a ${kind}`);
        assert.equal(await ask(B, kind, id, 'pending', spec.moved, action), 'changed', `a colleague's, action ${action}`);
        assert.equal(await ask(A, kind, id, spec.moved, spec.moved, action), 'holds', `the row he saw, action ${action}`);
      }
    });
  }

  test('complaint: the word «takedown» is not the case\'s action, so it is `changed` exactly as with NULL; the complaint\'s own action is still `same`', async () => {
    await world();
    const A = await moderator();
    const { case_number } = (await db.query(`SELECT * FROM complaint_register($1,$2,'ad'::complaint_category,$3,$4,'',NULL::bytea,'')`,
      ['مقدم الشكوى', phone(), 'موضوع الشكوى', 'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.'])).rows[0];
    await asMod(A, (c) => c.query('SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [case_number, 'inReview', 'underStudy', null]));
    assert.equal(await ask(A, 'complaint', case_number, 'received', 'inReview', 'underStudy'), 'same', 'CONTROL: the complaint\'s own action');
    assert.equal(await ask(A, 'complaint', case_number, 'received', 'inReview', 'takedown'), 'changed', 'not the action the case holds');
    assert.equal(await ask(A, 'complaint', case_number, 'received', 'inReview', null), 'changed', 'the same as asking nothing');
  });
});

// ======================================================================================================================================
describe('Q  took_down is the report\'s HISTORY: the leg reads whether THIS decision hid the content (took_down AND took_down_at = resolved_at)', () => {
  // `report_restore` (0533) un-hides the content and dismisses the report, but never clears `took_down` / `took_down_at` (the CHECK at 0120 ties them together, and a second restore needs `took_down`). So `took_down` alone says «this
  // report took something down at some point», not «the decision being replayed did». The door writes `took_down_at` and `resolved_at` from ONE now(), so the pair meets exactly when THIS decision hid something.
  const restore = (mod, r) => asMod(mod, (c) => c.query('SELECT report_restore($1, $2)', [r.id, 'أعيد المحتوى بعد المراجعة']));
  const reopen = (mod, r) => resolve(mod, r, false, 'pending');
  const oneClock = async (r) => (await db.query('SELECT took_down, took_down_at = resolved_at AS one_clock FROM reports WHERE id = $1', [r.id])).rows[0];

  test('Q1: takedown, then his own RESTORE (the report is dismissed, the content is back), then the press that asks a takedown on that dismissal: `changed`, never `same` with the content live', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, true);
    assert.equal(await listingLive(r), false, 'CONTROL: the takedown hid it');
    await restore(A, r);
    assert.deepEqual(await reportRow(r), { status: 'dismissed', took_down: true, resolved_by: A }, 'CONTROL: the restore dismissed it and left took_down (the history) set');
    assert.equal(await listingLive(r), true, 'CONTROL: the content is back');
    assert.deepEqual(await oneClock(r), { took_down: true, one_clock: false }, 'CONTROL: the restore wrote resolved_at, so the takedown\'s time and the decision\'s time no longer meet');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'dismissed', 'takedown'), 'changed', 'WRONG PICK: `same` is a 200 that wrote nothing, with the content live and `tookDown: true` in the answer');
    assert.equal(await ask(A, 'report', r.id, 'resolved', 'dismissed', 'takedown'), 'changed', 'seen resolved, the press that follows the takedown on screen');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'dismissed', null), 'same', 'CONTROL: a press that asks no takedown keeps 0535\'s answer (his own dismissal landed)');
    assert.equal(await ask(A, 'report', r.id, 'dismissed', 'dismissed', 'takedown'), 'holds', 'CONTROL: the row he saw is the row it holds');
  });

  test('Q2: takedown, restore, REOPEN, resolve WITHOUT a takedown, then the stale press that asks a takedown: `changed`; the same press asking none is `same`', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, true);
    await restore(A, r);
    await reopen(A, r);
    await resolve(A, r, false);
    assert.deepEqual(await reportRow(r), { status: 'resolved', took_down: true, resolved_by: A }, 'CONTROL: resolved by A, with the old takedown still on the row as history');
    assert.equal(await listingLive(r), true, 'CONTROL: the content is live');
    assert.deepEqual(await oneClock(r), { took_down: true, one_clock: false });
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'changed', 'WRONG PICK: `took_down` alone answers `same` here, with the listing live');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'same', 'CONTROL: no takedown asked, 0535\'s answer');
  });

  test('Q3: a takedown that hid the content AGAIN after a restore is the decision that took it down: the pair meets, `same`; and a straight own takedown is `same` (the controls)', async () => {
    await world();
    const A = await moderator();
    const straight = await filedReport();
    await resolve(A, straight, true);
    assert.deepEqual(await oneClock(straight), { took_down: true, one_clock: true }, 'CONTROL: the door wrote both from one now()');
    assert.equal(await ask(A, 'report', straight.id, 'pending', 'resolved', 'takedown'), 'same', 'a straight own resolve-with-takedown is still same');
    const again = await filedReport();
    await resolve(A, again, true);
    await restore(A, again);
    await reopen(A, again);
    await resolve(A, again, true);                                                   // the content is live again, so THIS decision hides it
    assert.equal(await listingLive(again), false, 'CONTROL: hidden again by this decision');
    assert.deepEqual(await oneClock(again), { took_down: true, one_clock: true }, 'CONTROL: the pair meets at the new decision');
    assert.equal(await ask(A, 'report', again.id, 'pending', 'resolved', 'takedown'), 'same', 'his takedown press landed, its answer was lost');
  });

  test('Q4: the reopened OWN takedown (the widened accepted edge): the content was ALREADY hidden by this report\'s earlier decision when the new press landed, so it hid nothing and the replay is `changed`', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    for (const reopener of [A, B]) {
      const r = await filedReport();
      await resolve(A, r, true);
      await reopen(reopener, r);
      await resolve(A, r, true);                                                     // hidden = 0: the listing is already down
      assert.equal(await listingLive(r), false, 'CONTROL: the content is down');
      assert.deepEqual(await reportRow(r), { status: 'resolved', took_down: true, resolved_by: A });
      assert.deepEqual(await oneClock(r), { took_down: true, one_clock: false }, `CONTROL: the second decision hid nothing (reopened by ${reopener === A ? 'A' : 'B'})`);
      assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'changed', 'THE ACCEPTED EDGE, widened (the lead, 6 Dec, fix round 1): nothing is written either way and the content is down; only the sentence is less exact');
      assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'same', 'CONTROL: a press that asks no takedown is still the same');
    }
  });

  test('Q5: a NULL in either column of the pair reads as «not taken» (no pending report is `same` for a takedown press)', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await resolve(A, r, true);
    await reopen(A, r);                                                              // pending: resolved_at NULL, took_down_at set
    assert.deepEqual((await db.query('SELECT status::text AS s, resolved_at IS NULL AS no_resolved_at, took_down_at IS NOT NULL AS has_took_down_at FROM reports WHERE id = $1', [r.id])).rows[0], { s: 'pending', no_resolved_at: true, has_took_down_at: true });
    assert.equal(await ask(A, 'report', r.id, 'resolved', 'pending', 'takedown'), 'changed', 'resolved_at NULL: the pair is NULL, never taken');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'pending', 'takedown'), 'holds', 'CONTROL: seen pending, holds');
  });
});

// ======================================================================================================================================
describe('E  the accepted edge: content ALREADY hidden when the press landed leaves this decision without a takedown of its own, so the lost-answer replay is `changed` (Q4 is the report\'s own earlier decision)', () => {
  test('the door hid nothing (hidden = 0), took_down stayed false; nothing is written either way and the content is down; only the sentence is less exact', async () => {
    await world();
    const A = await moderator();
    const r = await filedReport();
    await db.query('UPDATE listings SET deleted_at = now() WHERE id = $1', [r.listing]);   // somebody else (the owner, a colleague) took it down first
    await resolve(A, r, true);
    assert.deepEqual(await reportRow(r), { status: 'resolved', took_down: false, resolved_by: A }, 'CONTROL: his takedown press hid nothing, so the report took nothing down');
    assert.equal(await listingLive(r), false, 'CONTROL: the content is down');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', 'takedown'), 'changed', 'THE ACCEPTED EDGE (the lead, 6 Dec): changed, not same; the helper never reads the target table');
    assert.equal(await ask(A, 'report', r.id, 'pending', 'resolved', null), 'same', 'CONTROL: a replay that asks no takedown is still the same');
  });

  test('the content was hidden by ANOTHER report first: this report\'s takedown press hid nothing, so its replay is `changed` too, while the other report\'s own replay is `same`', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    const first = await filedReport();
    await resolve(B, first, true);                                                   // B's report hides the listing
    const owner = first.owner, reporter = await account('مبلّغ آخر');
    const second = { listing: first.listing, owner, id: (await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, content_id, reason, content_summary) VALUES ($1, $2, 'good', $3, 'spam', 'بلاغ ثان') RETURNING id`, [reporter, owner, first.listing])).rows[0].id };
    await resolve(A, second, true);                                                  // hidden = 0
    assert.deepEqual(await reportRow(second), { status: 'resolved', took_down: false, resolved_by: A }, 'CONTROL: the second report took nothing down');
    assert.equal(await ask(A, 'report', second.id, 'pending', 'resolved', 'takedown'), 'changed', 'THE ACCEPTED EDGE: changed; the content is down and nothing is written');
    assert.equal(await ask(B, 'report', first.id, 'pending', 'resolved', 'takedown'), 'same', 'CONTROL: the report whose decision hid it replays as same');
  });
});

// ======================================================================================================================================
describe('G  the grants and the guard: the app executes and nobody else; one overload; a stranger is refused by name', () => {
  test('EXECUTE: mokawlon_app yes; mokawlon_worker, mokawlon_ro and PUBLIC no; calling it as the worker or the read-only login is 42501', async () => {
    const fn = (await db.query(`SELECT p.oid, p.prosecdef, p.provolatile, p.proconfig, pg_get_function_arguments(p.oid) AS args,
        has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app_exec, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker_exec,
        has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro_exec, has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec,
        obj_description(p.oid, 'pg_proc') AS comment
      FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'moderation_state_holds'`)).rows;
    assert.equal(fn.length, 1, 'one overload: the replaced function, not a second beside it');
    const [f] = fn;
    assert.deepEqual([f.app_exec, f.worker_exec, f.ro_exec, f.public_exec], [true, false, false, false], 'a replaced definer loses its grants: this one says them again');
    assert.deepEqual([f.prosecdef, f.provolatile, f.proconfig], [true, 'v', ['search_path=public']]);
    assert.equal(f.args, 'p_kind text, p_key text, p_seen text, p_want text DEFAULT NULL::text, p_action text DEFAULT NULL::text, p_note text DEFAULT NULL::text', 'the SAME signature as 0535');
    assert.ok(f.comment.includes('(0536)'), 'the comment says what p_action is for a report press (and names the migration)');   // not a regex on the word: the schema audit refuses a pattern that matches the words of a named refusal
    for (const client of [worker, ro]) {
      await client.query('BEGIN');
      try {
        const e = await refusalOf(() => client.query(`SELECT moderation_state_holds('report', $1, 'pending', 'resolved', 'takedown')`, [randomUUID()]));
        assert.equal(e?.code, '42501', 'no EXECUTE');
      } finally { await client.query('ROLLBACK'); }
    }
  });

  test('a stranger and a moderator who has not stepped up are refused BY NAME before anything is read, with the takedown asked', async () => {
    await world();
    const stranger = await account('غريب'), lapsed = await moderator();
    await db.query('DELETE FROM moderator_elevations WHERE account_id = $1', [lapsed]);
    const r = await filedReport();
    for (const who of [stranger, lapsed, null]) {
      assert.deepEqual(await refusalOf(() => ask(who, 'report', r.id, 'pending', 'resolved', 'takedown')), { code: '42501', constraint: 'moderator_elevated' });
    }
    assert.equal(await ask(await moderator(), 'report', r.id, 'pending', 'resolved', 'takedown'), 'holds', 'CONTROL: an elevated moderator is answered');
  });
});

// ======================================================================================================================================
describe('W  it writes nothing with the action asked', () => {
  test('holds, changed, same and no row, each with the takedown asked, leave the report, the listing, every notice and the outbox as they were', async () => {
    await world();
    const A = await moderator(), B = await moderator();
    const r1 = await filedReport(), r2 = await filedReport();
    await resolve(A, r1, false);
    await resolve(A, r2, true);
    const snapshot = async () => JSON.stringify((await db.query(`SELECT
      (SELECT count(*)::int FROM notifications) AS n, (SELECT count(*)::int FROM outbox) AS o,
      (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM reports r) AS reports, (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM listings l) AS listings`)).rows[0]);
    const before = await snapshot();
    await ask(A, 'report', r1.id, 'pending', 'resolved', 'takedown');            // changed
    await ask(A, 'report', r2.id, 'pending', 'resolved', 'takedown');            // same
    await ask(B, 'report', r2.id, 'pending', 'resolved', 'takedown');            // changed
    await ask(A, 'report', r2.id, 'resolved', 'resolved', 'takedown');           // holds
    await ask(A, 'report', randomUUID(), 'pending', 'resolved', 'takedown');     // no row
    assert.equal(await snapshot(), before);
  });
});

// ======================================================================================================================================
describe('M  file against file: 0536 is 0535 with the report branch, the flag it reads and the one `same` test changed, and the grants as 0535 has them', () => {
  const sqlOf = (name) => readFileSync(join(MIGRATIONS, name), 'utf8');
  const code = (sql) => sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');
  /** The function body between its `AS $$` and its `END $$;`, whole lines, comments and all. */
  const body = (sql) => sql.slice(sql.indexOf('AS $$'), sql.indexOf('END $$;') + 'END $$;'.length).split('\n');
  /** Lines of `a` that are not in `b`, by a longest-common-subsequence pass, in order. */
  function removedLines(a, b) {
    const n = a.length, m = b.length, t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (a[i] === b[j]) { i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) out.push(a[i++]); else j++; }
    while (i < n) out.push(a[i++]);
    return out;
  }
  const noComments = (lines) => lines.filter((l) => !l.trimStart().startsWith('--')).map((l) => l.replace(/\s+--.*$/, ''));

  test('the migration exists, replaces ONE function with the same signature, and restates the REVOKE and the GRANT exactly as 0535 has them', () => {
    assert.ok(FILE, 'the 0536 migration is not in the migrations directory under its name');
    const sql = code(sqlOf(FILE)), old = code(sqlOf(FILE_0535));
    assert.equal((sql.match(/CREATE (OR REPLACE )?FUNCTION/g) ?? []).length, 1, 'one function');
    assert.ok(/CREATE OR REPLACE FUNCTION moderation_state_holds\(p_kind text, p_key text, p_seen text, p_want text DEFAULT NULL, p_action text DEFAULT NULL, p_note text DEFAULT NULL\)/.test(sql), 'the signature of 0535');
    const grants = (s) => s.split('\n').filter((l) => /^(REVOKE|GRANT) /.test(l));
    assert.equal(grants(sql).length, 2);
    assert.deepEqual(grants(sql), grants(old), 'REVOKE and GRANT, word for word');
    assert.equal((sql.match(/COMMENT ON FUNCTION moderation_state_holds\(text, text, text, text, text, text\)/g) ?? []).length, 1, 'the comment is restated');
  });

  test('the two bodies differ in exactly the declared flag, the report\'s SELECT and the generic `same` test; the other six branches, the checks, the lock and the complaint and cancel paths are byte for byte', () => {
    const a = noComments(body(sqlOf(FILE_0535))), b = noComments(body(sqlOf(FILE)));
    assert.ok(a.length > 60 && b.length > 60, 'both bodies were found');
    const gone = removedLines(a, b).map((l) => l.trim()), added = removedLines(b, a).map((l) => l.trim());
    assert.deepEqual(gone, [
      'me uuid; s text; by_ uuid; cid uuid; cs complaint_status; act text; note_ text; open_ boolean; rev_at timestamptz; mark_ timestamptz;',
      'SELECT status::text, resolved_by INTO s, by_ FROM reports WHERE id = p_key::uuid FOR UPDATE;',
      'IF p_want IS NOT NULL AND s = p_want AND by_ = me THEN RETURN \'same\'; END IF;',
    ], 'the lines 0535 had that 0536 does not');
    assert.equal(added.length, 4, `the lines 0536 has that 0535 did not: ${JSON.stringify(added)}`);
    assert.ok(added[0].startsWith('me uuid; s text; by_ uuid; cid uuid; cs complaint_status; act text; note_ text; open_ boolean; rev_at timestamptz; mark_ timestamptz;') && /took_ boolean/.test(added[0]), 'the declaration only grows a flag');
    assert.ok(/SELECT status::text, resolved_by, took_down AND took_down_at = resolved_at INTO s, by_, took_ FROM reports WHERE id = p_key::uuid FOR UPDATE;/.test(added[1]), 'the report\'s SELECT still locks by primary key, and reads whether THIS decision hid the content (took_down AND took_down_at = resolved_at)');
    const same = `${added[2]} ${added[3]}`;
    assert.ok(/^IF p_want IS NOT NULL AND s = p_want AND by_ = me /.test(same) && /THEN RETURN 'same'; END IF;$/.test(same), 'the same test keeps its three legs and its answer');
    assert.ok(/p_kind <> 'report'/.test(same) && /p_action IS DISTINCT FROM 'takedown'/.test(same) && /took_ IS TRUE/.test(same), 'and gains the takedown leg: not a report, or no takedown asked, or the report took one down');
  });
});
