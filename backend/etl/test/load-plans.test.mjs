// منصة مقاولون — the plans loader, driven end to end over a fabricated source.
//
// WHY THIS EXISTS. `*/plan` has zero documents, so no run exercises this loader
// and every check around it is green with the mechanism absent — the purest
// form of it. The claim that cannot be tested any other way is the LOAD ORDER:
// every milestone in, THEN the acceptance, THEN the statuses. Get it backwards
// and `trg_plan_stages_structure` — ENABLE ALWAYS, no ETL exemption — silently
// nulls `accepted_by_contractor_at`, and nothing raises. The plan then has no
// acceptance, which stops the next milestone starting and changes the figure a
// schedule may finish a job on.
//
// Without this, that mutant is unkillable until cutover, on real money rows.
// (`mokawlon-2f` proposed it; the negative arm is theirs too — stamp the
// acceptance first and show it wiped, so the hazard is demonstrated rather than
// argued from a trigger definition.)
//
// ONE TRANSACTION, AND THE ROLE IS SET INSIDE IT. `set_config('app.role','etl',
// true)` passes `is_local`, so the declaration lasts for the transaction and
// not the session. A harness that set the role and then opened a transaction
// per document would pass while standing in for a pipeline that would fail with
// `42501 drafting the schedule belongs to the customer` — the doors would be
// admitting a caller the runner does not resemble. `load.mjs` wraps every
// loader in one transaction; so does this. (`mokawlon-2f` again.)
//
// It rolls back. Nothing here is kept, and every assertion runs before that.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { triggersAsExpected } from '../src/verifiers.mjs';
import { scanMigrations } from '../src/trigger-scan.mjs';
import { NO_TRANSITION } from '../src/transitions.mjs';
import pg from 'pg';
import * as plans from '../src/load/plans.mjs';
import * as jobs from '../src/load/jobs.mjs';
import { requestsMatchSource, jobsMatchSource } from '../src/verifiers.mjs';
import { digitsOf } from '../src/phone-identity.mjs';

// NEVER GUESS A URL. This read `process.env.DATABASE_URL || 'postgres://…
// @localhost:55432/mokawlon'`, and 55432 is `mk-pg` — a container that belongs
// to whichever agent built it. `mokawlon-3a` ran the suite with no
// `DATABASE_URL` expecting six loud skips as a control arm, got `skipped 0`,
// and had silently connected to another session's database; the control
// measured nothing. Harmless here only because this file is BEGIN/ROLLBACK with
// no TRUNCATE, which is not true of `backend/db`, where the same guess was
// removed from the pre-push hook for being "a trap rather than a feature".
//
// So the fallback is gone. With no `DATABASE_URL` this skips loudly, which is
// the honest of the two outcomes and the one the rest of this file already
// chose.
const CONN = process.env.DATABASE_URL ?? '';
let db = null, dir = null, why = '';

/// A DATABASE IS REQUIRED UNLESS SOMEBODY SAYS OTHERWISE, and the default is that
/// way round on purpose. The first version had it inverted — `MK_DB_REQUIRED=1`
/// on the `test:db` script — and `mokawlon-e6` measured what that left open:
///
///     node --test test/load-plans.test.mjs     ->  skipped 6, exit 0
///
/// Running the file directly is the FIRST thing a new caller reaches for; it is
/// how e6 measured the disarm. Bypassing the script bypassed the arming, and the
/// disarmed state was skip-and-pass — exactly the condition an exit code cannot
/// tell from having run. So the guard against "a green that checked nothing" was
/// itself a green that checked nothing, by its own standard.
///
/// Inverted, it fails closed: every caller gets the strict behaviour, and the one
/// place that legitimately wants a skip — the broad `npm test`, which runs in
/// environments with no database at all — opts out by name. A new caller cannot
/// disarm it by not knowing about it, only by asking.
///
/// The step is here BECAUSE these six tests once ran in no environment at all —
/// `ci.yml` records it — and the step added to fix that could itself pass while
/// they ran nowhere: with no database this skipped six and exited 0, and an
/// exit code is the entire verdict the gate reads. A banner is loud to a human
/// and silent to CI, which is the only reader that blocks a push.
///
/// So the fix for "these tests run nowhere" was a step that could not tell the
/// difference between running them and not.
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';

/// Turns "no database" from a skip into a failure, but only when asked for.
function refuseIfRequired() {
  if (!REQUIRED) return;
  throw new Error(
    `no database was reached (${why}) — `
    + 'the six checks below would have skipped and the run would have exited 0');
}

/// The reason, not its projection. `pg` rejects a refused connection with an
/// AggregateError whose own `.message` is the EMPTY STRING and whose reasons
/// live one per address it tried in `.errors`, so `err.message` printed
///
///     NO DATABASE — the plans load order is NOT checked ()
///
/// for a database that was simply not running — the one case a reader needs the
/// reason. (`mokawlon-3a`, who found it in the sibling banner in `backend/api`.)
/// BOTH entries, not `.errors[0]`: they are one address family each, and a
/// server listening on IPv4 only refuses ::1 and answers 127.0.0.1, so quoting
/// the first arm alone sends the reader after the wrong stack.
///
/// `backend/api/src/health.ts` exports `describeRejection`, which is this logic.
/// The two packages share no module, so this is a deliberate second copy — if
/// you change one, the other is the one to check.
function reasonFor(err) {
  if (err instanceof Error && err.message !== '') return err.message;
  const inner = err?.errors;
  if (Array.isArray(inner)) {
    const parts = [];
    for (const one of inner) {
      const m = one instanceof Error ? one.message : String(one);
      if (m !== '' && !parts.includes(m)) parts.push(m);
    }
    if (parts.length > 0) return parts.join('; ');
  }
  return String(err);
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mk-plans-'));
  if (!CONN) { why = 'DATABASE_URL is not set'; refuseIfRequired(); return; }
  try {
    db = new pg.Client({ connectionString: CONN });
    await db.connect();
  } catch (err) {
    db = null;
    why = reasonFor(err);
    // AND THIS ONE REFUSES WHATEVER THE CALLER SAID. The opt-out excuses an
    // ABSENT database — "there is none here, skip and say so" — and has no
    // honest meaning for an unreachable one: naming a database and failing to
    // reach it is a failure whether or not skipping was acceptable, because the
    // caller did name it.
    //
    // `mokawlon-2f` measured the variant against the version that let the
    // opt-out cover both, and the row that decided it was not the one either of
    // us was looking at:
    //
    //     npm test, with a STALE exported DATABASE_URL
    //       covering both:   exit 0, 32 pass, 6 SKIPPED
    //       this version:    exit 1
    //
    // A developer pointing at a container they stopped last week ran the suite,
    // read 32 pass, and did not run the six checks that put the real query in
    // front of the real schema. That is this file's own failure mode turned on
    // the daily loop rather than on the gate, and it is the likelier of the two
    // to happen. What looked like the variant's cost — a red for someone with a
    // dead URL exported — is it saying something true that they do not
    // currently hear.
    //
    // It also makes the ambient-variable hole unreachable rather than merely
    // guarded: the gate always names a database, so it always takes this
    // branch, so an exported opt-out cannot excuse anything that matters.
    throw new Error(
      `DATABASE_URL names a database and it could not be reached (${why}) — `
      + 'the six checks below would have skipped and the run would have exited 0. '
      + 'Unset DATABASE_URL to skip them deliberately, or point it at a database '
      + 'that is running.');
  }
});
after(async () => {
  await db?.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/// Skips LOUDLY, the way `fixtures-vs-production` does: a silent pass here is
/// the exact shape of the failure this file exists to catch.
function needDb(t) {
  if (db) return false;
  console.log(`NO DATABASE — the plans load order is NOT checked (${why})`);
  t.skip(`no database to load into: ${why}`);
  return true;
}

/// Built, never typed. The PII scan reads every tracked file, and this is one —
/// a literal here would enter the census and the known-numbers ledger with it.
/// `+96650000000N` is the invented shape the fixtures use.
const phone = (n) => '+9665' + String(n).padStart(8, '0');

/// The synthetic export. `load('*/plan', dir)` reads `__plan.jsonl` from here.
function source(docs) {
  writeFileSync(join(dir, '__plan.jsonl'),
                docs.map((d) => JSON.stringify(d)).join('\n') + '\n');
}

/// A hired contractor on an in-progress project, plus the identity-map row the
/// loader resolves the request through. Everything `plan_open` insists on.
async function hire(tag) {
  const cuPhone = phone(tag * 2 - 1), coPhone = phone(tag * 2);
  const [cu, co] = (await db.query(
    'INSERT INTO accounts (phone) VALUES ($1),($2) RETURNING id',
    [cuPhone, coPhone])).rows.map((r) => r.id);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [co]);
  const req = (await db.query(
    "INSERT INTO requests (customer_id, slug, details, status, published_at)"
    + " VALUES ($1,$2,'بناء عظم','open',now()) RETURNING id",
    [cu, 'r-load-plans-' + tag])).rows[0].id;
  const app = (await db.query(
    'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,300000)'
    + ' RETURNING id', [req, co])).rows[0].id;
  // The transition, not the end state: the approval trigger is what creates the
  // engagement and moves the request to inProgress, both of which `plan_open`
  // requires.
  await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1",
                 [app]);
  const date = '2026-01-0' + tag;
  const srcPath = 'users/' + cuPhone + '/askedServices/' + date;
  await db.query(
    "INSERT INTO migration_id_map (source_path, entity, entity_id) VALUES ($1,'requests',$2)",
    [srcPath, req]);
  return { cu, co, cuPhone, coPhone, req, srcPath };
}

const agreement = (f, over = {}, stages = null) => ({
  path: f.srcPath + '/plan/agreement',
  id: 'agreement',
  data: {
    contractorPhone: f.coPhone,
    contractorName: 'مؤسسة البناء',
    stages: stages ?? [
      { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid',
        updatedAt: '2026-01-05 10:00:00.000' },
      { id: 's2', title: 'العظم', amount: 120000, status: 'inProgress',
        note: 'جارٍ التنفيذ' },
      { id: 's3', title: 'التشطيب', amount: 80000 },
    ],
    acceptedByContractor: true,
    acceptedAt: '2026-01-02 09:00:00.000',
    createdAt: '2026-01-01 08:00:00.000',
    ...over,
  },
});

const newRun = async () => (await db.query(
  "INSERT INTO migration_runs (collection) VALUES ('*/plan') RETURNING id")).rows[0].id;

/// One transaction, the role inside it, always rolled back.
async function asPipeline(body) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    return await body();
  } finally { await db.query('ROLLBACK'); }
}

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];

// ---------------------------------------------------------------------------

// T ON THE SCHEMA THE MIGRATIONS BUILD (LB-6f). T refuses a load's commit, and its own tests feed it a
// stub: from 0318 it refused every full load over `accounts`, whose UPDATE-only trigger
// `accounts_poster_first_name` is excused by name in `transitions.mjs`, and nothing ran it against the real trigger list. This does. Its set
// is every trigger that fires on UPDATE and never on INSERT, by `pg_trigger`'s bits, checked a trigger at
// a time (LB-6f F1 and F2).
test('T: the migrated schema\'s triggers that fire on UPDATE and never on INSERT are the ones the ETL plans for or excuses', async (t) => {
  if (needDb(t)) return;
  const r = await triggersAsExpected.run({ sql: db });
  assert.deepEqual([r.ok, r.detail], [true, []], 'T refuses the schema the migrations build: ' + JSON.stringify(r));
  assert.deepEqual(r.counts, { onUpdateNeverInsert: 71, planned: 6, excused: 65 },
    'the seventy-one, six planned and sixty-five excused by name');
});

// AND THE TWO WITNESSES AGREE, run rather than written down. T's comment once said both read "applications,
// messages, plan_stages, reviews" — an observation made once. The text parse is what the no-database test
// reads; this holds it to the catalogue, a trigger at a time, with the function each runs.
test('the text witness reads the same triggers as the catalogue, each with its function', async (t) => {
  if (needDb(t)) return;
  const text = [...scanMigrations(new URL('../../db/migrations/', import.meta.url)).values()]
    .map(({ table, trigger, fn }) => `${table}.${trigger} ${fn}`).sort();
  const { rows } = await db.query(
    `SELECT rel.relname || '.' || t.tgname || ' ' || p.proname AS k
       FROM pg_trigger t JOIN pg_class rel ON rel.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid
      WHERE NOT t.tgisinternal AND rel.relnamespace = 'public'::regnamespace
        AND t.tgtype & 16 <> 0 AND t.tgtype & 4 = 0`);
  const catalogue = rows.map((r) => r.k).sort();
  assert.equal(catalogue.length, 71, 'the control: the catalogue query found the set');
  assert.deepEqual(text, catalogue);
});

// EVERY BODY AN EXCUSE WAS READ FROM, PINNED (mokawlon-2a's reviewer, T-2 F2). An excuse in
// `transitions.mjs` is a claim about what a function does, keyed by its name: a trigger re-pointed at
// another function is refused, but an edit to the function itself was not seen — `touch_updated_at`,
// planted to write a second table, left T and every ETL test green. And an excuse can rest on a trigger
// outside the set it excuses: the moderators-told-again excuse on the INSERT trigger's function returning
// for the load, the poster excuse on the project's own insert copying the name. So each body is pinned by
// its md5, written out, and so is each INSERT trigger an excuse rests on. A red here is a reason to
// re-read the excuses naming that function, then re-pin — never to re-pin alone.
const BODIES = {
  // The twenty-six functions the excuses name.
  // 0498: the Nafath guard of the owner's own put-backs, and the ETL bypass it asks through (nafath_stops_me, below).
  trg_needs_nafath: '1831e83ad63eed4bcaccff37c01b40cb',
  complaint_counter_guard: 'dd35b7c853fce3321d48802a5d90a629',
  complaint_evidence_change_guard: 'b29bbac9db432e2745c0cf7abff8f32a',
  // 0541: re-pinned after re-reading REFUSES against it. The body gained one exemption, inside its refusal of an edit of a frozen column: an address (`intake_ip`) may be CLEARED to NULL by the
  // worker or the owner once the complaint is ninety days old. It still writes nothing, still opens with the load's bypass, and still refuses an update or a delete it judges wrong; an insert is neither.
  complaints_guard: '55efef725f3e7f9660a9049868aac6cc',
  deny_change: '00fd4cf2cb266eef069870b212416f03',
  touch_updated_at: 'f234abd95efe1212814d1dec2d25c4ce',
  trg_advert_chats_follow: 'fabe10fffcd697eeaea953461c3605db', // 0447: the chats that close with their advert, at COMMIT
  trg_accounts_city_reaches_portfolio: '4db64279109d8e0397d0cd38fb380ee0',
  trg_accounts_email_unverified: 'ea9b009aae300b88babd3e15b7bb10d0',
  trg_accounts_rename_unverifies: '38fadc865e4908c94e574104f6342fd5',
  // 0501: the freeze compares the offer's new terms too (mode, period, price as sent, warranty); it still writes nothing and
  // only refuses an update, so REFUSES holds as written (re-read 21 Nov 2026).
  trg_applications_hired_terms: 'cbbc52926f14e4a7d1c2bd8fe6e90109',
  trg_content_views_frozen: 'f0bb8aa86b1270cc04454fa24e56fb7a',
  trg_engagement_parties_frozen: 'dfe523b9cf19b78be7b6dabbe7bde7eb',
  // 0487: ends a hire's open requests when it ends; no loader writes `project_asks`, so a load finds none to end.
  trg_engagement_ends_open_asks: '4f9d9c2f74fc1b1053b7125425634206',
  trg_listings_reopen_deals: '3e62cf355ee37beab679fec825ff1876', // 0447: the twin of 0424
  trg_listings_void_deals: '51e46b274b5fde3dac9e1cd201f3c19b', // 0434: + the notice to the person named; 0450: it opens the deal's chat; 0454: its title cut at a word, with «…» (excuse re-read each time)
  trg_messages_immutable: '958ac33bcde268d9983910cf0a7885e9',
  trg_poster_first_name: 'c7227cd246ef0964418d65c2465770e3',
  trg_properties_reopen_deals: '66d7e0aff54bd982924fcfa27e5b4910', // 0424
  trg_properties_void_deals: 'e8f605a3840fe5df5caa0c6e913dbbad', // 0434: + the notice to the person named; 0450: it opens the deal's chat; 0454: its title cut at a word, with «…» (excuse re-read each time)
  trg_rating_delta: '2d4d4bb51d8572af757695f072c77b7d',
  trg_report_closed_lets_held_photos_go: '960b26c992defd96b3acd278169eff3a',
  // 0507: a return to pending is told on its own, unread, naming the item; 0509: a new one rides the quarter hour's notice
  // only while it is unread. TELLS_AGAIN re-read 23 Nov 2026 after each and it holds as written: the body still returns at once
  // in ETL mode (`app_is_etl()`) and still writes only notices.
  // 0511: restated from 0509's text with one line changed (an INSERT whose `replaces` is set is told on its own); the first statement is still
  // `IF app_is_etl() THEN RETURN NULL`, which every excuse above rests on (re-read, then re-pinned).
  trg_submission_tells_moderators: '545f0142abcf977bdb93aa07058da560',
  // 0468, 0471, 0472: each writes only notices and returns at once in ETL mode (the excuses say so).
  trg_advert_reserved_tells: '15bb676094c0675501bf865d79a384da',
  trg_saved_advert_tells_savers: 'f2cbc038e3bcd9496c643fb78592fd46',
  // 0479: passes over a quote the hire turned out (the hire tells it); still notices only, still returns at once in ETL mode.
  trg_saved_project_tells_savers: '184e5918944773cda9cf79af1e98355a',
  // 0479: clears the hire mark when a status other than rejected is written; the load writes no mark.
  trg_applications_lost_to_hire_follows: '75173c9249b2ac52d2b116574f669a25',
  // 0510: refuses a change of a refused or withdrawn quote's terms, and writes nothing (REFUSES).
  trg_applications_closed_terms: 'cb339efea0de428f44e76af247c540f1',
  // 0515: refuses a hire while a contractor's price or schedule waits for the customer, and writes nothing; it opens with the load's bypass.
  trg_applications_answer_first: '9431a8807d2148da417ac9a37e239385',
  // 0525: refuses a status change of an offer a block ended, and writes nothing; it opens with the load's bypass, and the loader never writes the mark.
  trg_applications_block_closed_stays: 'e5d8e099cb2270fbc63389cac84b5ec4',
  // 0532: refuses a status change of an offer a moderator's cancel of the project ended, and writes nothing; it opens with the load's bypass, and the loader never writes the mark.
  trg_applications_moderator_cancelled_stays: '1927330ff24dd4c6c563fdf0e1233d19',
  // 0503: clears a milestone's offered end when its dates move; the load writes no milestone.
  trg_milestones_offered_end_follows: '749958070b24efdcc522fd6146ecedfa',
  trg_saved_contractor_tells_savers: '556df3601d663083a00e758e47383e41', // 0476: the same shape
  // What they rest on: the load's bypass, which most of them open with; the project's own insert, which
  // copies the poster's name; the request's insert, which the rename excuse says sets the badge; and the
  // photograph's own insert, which the move excuse says reads the account's city (0335); and the rating counters' two INSERT
  // triggers with the one writer they call, which the rating excuse says count a review at its final state (0402); and the
  // closed chats' sync, which the 0447 excuses say tells nobody in ETL mode, with the insert trigger they say marks a chat opened
  // later.
  // 0456 re-read: it locks the profile first and refreshes the contractor's stored overall; the INSERT trigger runs the same body, so
  // a row inserted at its final state still skips nothing it does (the excuse says so, and verifier H now recounts the overall too).
  // Re-pinned once more when the migration was renumbered 0455 -> 0456: a comment in the body names it; nothing else moved.
  account_rating_add: '867b2e728e259aa6b2e428966e7913a9',
  // 0498: what ASKS_NAFATH rests on: nobody is asked in ETL mode.
  nafath_stops_me: '1082b47c8efb6fdcaef69876f245a513',
  advert_chats_sync: 'ea0187bcda4a8b6da5b9fa65c1b2bbe6', // 0450: a notice opens the chat it changed; 0454: its label cut at a word, with «…» (the 0447 excuses re-read each time: in ETL mode it still tells nobody)
  trg_conversation_born_closed: '3b99d1fff6c06693a4721831840d2cde',
  app_is_etl: '5441f5219aa8dff7c3e1a3d44ce67fe0',
  trg_portfolio_effective_city: '40e3bf53f7ff92b85c173454bab97ba0',
  trg_set_poster_first_name: '4de1e48fa758bc0e30a1196780aa4faa',
  trg_verification_badge: '8f38382325b557af525bcb6026c14fb2',
};
const RESTS_ON = [
  'CREATE TRIGGER contractor_portfolio_effective_city BEFORE INSERT OR UPDATE OF city_id, account_id, effective_city_id ON public.contractor_portfolio FOR EACH ROW EXECUTE FUNCTION trg_portfolio_effective_city()',
  'CREATE TRIGGER conversations_born_closed BEFORE INSERT ON public.conversations FOR EACH ROW WHEN ((new.advert_kind = ANY (ARRAY[\'property\'::text, \'listing\'::text, \'request\'::text]))) EXECUTE FUNCTION trg_conversation_born_closed()',
  'CREATE TRIGGER listings_tell_moderators AFTER INSERT ON public.listings FOR EACH ROW WHEN (((new.status = \'pending\'::moderation_status) AND (new.deleted_at IS NULL))) EXECUTE FUNCTION trg_submission_tells_moderators()',
  'CREATE TRIGGER properties_tell_moderators AFTER INSERT ON public.properties FOR EACH ROW WHEN (((new.status = \'pending\'::moderation_status) AND (new.deleted_at IS NULL))) EXECUTE FUNCTION trg_submission_tells_moderators()',
  'CREATE TRIGGER property_reviews_rating_delta_row AFTER INSERT OR DELETE ON public.property_reviews FOR EACH ROW EXECUTE FUNCTION trg_rating_delta(\'property\')',
  'CREATE TRIGGER requests_set_poster_first_name BEFORE INSERT OR UPDATE OF customer_id, poster_first_name ON public.requests FOR EACH ROW EXECUTE FUNCTION trg_set_poster_first_name()',
  'CREATE TRIGGER requests_tell_moderators AFTER INSERT ON public.requests FOR EACH ROW WHEN (((new.status = \'pending\'::request_status) AND (new.deleted_at IS NULL))) EXECUTE FUNCTION trg_submission_tells_moderators()',
  'CREATE TRIGGER reviews_rating_delta_row AFTER INSERT OR DELETE ON public.reviews FOR EACH ROW EXECUTE FUNCTION trg_rating_delta(\'project\')',
  'CREATE TRIGGER sponsored_ads_tell_moderators AFTER INSERT ON public.sponsored_ads FOR EACH ROW WHEN (((new.status = \'pending\'::moderation_status) AND (new.deleted_at IS NULL))) EXECUTE FUNCTION trg_submission_tells_moderators()',
  'CREATE TRIGGER verification_requests_tell_moderators AFTER INSERT ON public.verification_requests FOR EACH ROW WHEN ((new.status = \'pending\'::verification_status)) EXECUTE FUNCTION trg_submission_tells_moderators()',
];

test('every function an excuse reads, and every INSERT trigger one rests on, is what it was read from', async (t) => {
  if (needDb(t)) return;
  // A new excuse naming a new function owes it a pin. Read from the declaration, in the direction that
  // can only add a demand; the values are written out above.
  const named = new Set(Object.values(NO_TRANSITION).flatMap((byTrigger) => Object.values(byTrigger).map((e) => e.fn)));
  assert.deepEqual([...named].filter((fn) => !Object.hasOwn(BODIES, fn)), [],
    'an excuse in src/transitions.mjs names a function whose body nothing pins');
  const { rows } = await db.query(
    `SELECT proname, md5(prosrc) AS md5 FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND proname = ANY($1)`, [Object.keys(BODIES)]);
  assert.equal(rows.length, Object.keys(BODIES).length, 'the control: each pinned function exists, once');
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.proname, r.md5])), BODIES,
    'a body an excuse in src/transitions.mjs was read from has changed: re-read the excuses naming it, then re-pin');
  const defs = (await db.query(
    `SELECT pg_get_triggerdef(t.oid) AS d FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE c.relnamespace = 'public'::regnamespace
        AND t.tgname IN ('contractor_portfolio_effective_city', 'conversations_born_closed', 'listings_tell_moderators', 'properties_tell_moderators',
                         'property_reviews_rating_delta_row', 'requests_set_poster_first_name', 'requests_tell_moderators',
                         'reviews_rating_delta_row', 'sponsored_ads_tell_moderators',
                         'verification_requests_tell_moderators')
      ORDER BY 1`)).rows.map((r) => r.d);
  assert.deepEqual(defs, RESTS_ON, 'an INSERT trigger an excuse in src/transitions.mjs rests on has changed');
});

test('the acceptance survives the load, which is the whole order', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const f = await hire(1);
    source([agreement(f)]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });

    assert.equal(out.loaded, 1, 'the schedule did not load: ' + JSON.stringify(out));
    assert.equal(out.quarantined, 0);

    const p = await one('SELECT * FROM project_plans WHERE request_id=$1', [f.req]);
    // THE ASSERTION THIS FILE EXISTS FOR. Every milestone insert clears this
    // column, so it is only still set if the acceptance was stamped after them.
    assert.ok(p.accepted_by_contractor_at,
      'the acceptance was wiped — the milestones were saved after it was stamped');
    // And it carries the figure, which a CHECK requires beside the timestamp
    // and `plan_recount` reads as the floor a schedule may finish a job on.
    assert.equal(Number(p.accepted_total), 300000);
    // The moment is the source's, not `now()`: `plan_accept` stamps the clock
    // and the loader corrects it afterwards.
    assert.equal(p.accepted_by_contractor_at.toISOString().slice(0, 10), '2026-01-02');
    // And so is when it was drawn up, the document's `createdAt`, which `plan_open`'s default
    // replaced until LB-6c.
    assert.equal(p.created_at.toISOString(), '2026-01-01T05:00:00.000Z');

    // Trigger-maintained, never written by the loader.
    assert.equal(Number(p.total_amount), 300000);
    assert.equal(Number(p.paid_amount), 100000);

    const stages = (await db.query(
      'SELECT stage_key, title, amount, status, note FROM plan_stages'
      + ' WHERE plan_id=$1 ORDER BY ordinal', [f.req])).rows;
    assert.deepEqual(stages.map((s) => [s.stage_key, Number(s.amount), s.status]),
      [['s1', 100000, 'paid'], ['s2', 120000, 'inProgress'], ['s3', 80000, 'pending']]);
    assert.equal(stages[1].note, 'جارٍ التنفيذ');

    // One synthesised opening row per non-pending milestone, `from_status` NULL
    // — the shape `0060` describes, and the reason the loader writes the status
    // directly instead of walking the matrix.
    const events = (await db.query(
      'SELECT e.to_status, e.from_status, e.ordinal FROM plan_stage_events e'
      + ' JOIN plan_stages s ON s.id = e.stage_id WHERE s.plan_id=$1'
      + ' ORDER BY s.ordinal', [f.req])).rows;
    assert.equal(events.length, 2, 'expected one opening row per non-pending milestone');
    assert.deepEqual(events.map((e) => e.to_status), ['paid', 'inProgress']);
    assert.ok(events.every((e) => e.from_status === null && e.ordinal === 1));
  });
});

test('and stamping the acceptance before the milestones wipes it', async (t) => {
  if (needDb(t)) return;
  // The negative arm, and the reason the order above is not decoration. This is
  // the same sequence with steps 1 and 2 swapped, by hand, through the same
  // doors — so a green test above cannot be green because the trigger is
  // inactive, misconfigured, or not firing for the ETL role.
  await asPipeline(async () => {
    const f = await hire(2);
    await db.query('SELECT plan_open($1)', [f.req]);
    await db.query(
      'UPDATE project_plans SET accepted_by_contractor_at = now(), accepted_total = 1'
      + ' WHERE request_id=$1', [f.req]);
    assert.ok((await one('SELECT accepted_by_contractor_at a FROM project_plans'
      + ' WHERE request_id=$1', [f.req])).a, 'the control never stamped an acceptance');

    await db.query('SELECT plan_save_structure($1, $2::jsonb)', [f.req, JSON.stringify(
      [{ id: 's1', title: 'الأساسات', amount: 100000 }])]);

    assert.equal((await one('SELECT accepted_by_contractor_at a FROM project_plans'
      + ' WHERE request_id=$1', [f.req])).a, null,
      'the milestones did NOT clear the acceptance — the hazard the load order '
      + 'avoids is not present, so the test above proves nothing');
  });
});

test('a milestone amount in words parks the schedule instead of loading zero', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const f = await hire(3);
    source([agreement(f, {}, [
      { id: 's1', title: 'الأساسات', amount: 'على السوم' },
      { id: 's2', title: 'العظم', amount: 120000 },
    ])]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });

    assert.equal(out.loaded, 0);
    assert.equal(out.quarantined, 1);
    // Refused BEFORE `plan_open`, so no header is left behind in the transaction.
    assert.equal(Number((await one(
      'SELECT count(*) n FROM project_plans WHERE request_id=$1', [f.req])).n), 0,
      'a plan header was opened for a schedule that was then parked');
    assert.equal((await one(
      'SELECT reason FROM migration_quarantine WHERE source_path=$1', [f.srcPath + '/plan/agreement']
    )).reason, 'plan_amount_unreadable');
  });
});

test('twin milestones park; milestones that merely collide both load', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    // Identical in title, amount and date: the source cannot say whether that is
    // one milestone written twice or two that happen to match, and the two
    // readings move the money in opposite directions.
    const f = await hire(4);
    source([agreement(f, {}, [
      { id: 'dup', title: 'دفعة', amount: 50000 },
      { id: 'dup', title: 'دفعة', amount: 50000 },
    ])]);
    let out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 0);
    assert.equal((await one(
      'SELECT reason FROM migration_quarantine WHERE source_path=$1',
      [f.srcPath + '/plan/agreement'])).reason, 'plan_duplicate_stage');

    // Same key, DIFFERENT amounts: plainly two milestones, so both load rather
    // than one being dropped — losing work the contractor did.
    const g = await hire(5);
    source([agreement(g, {}, [
      { id: 'dup', title: 'الأولى', amount: 50000 },
      { id: 'dup', title: 'الثانية', amount: 70000 },
    ])]);
    out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 1);
    const keys = (await db.query(
      'SELECT stage_key, amount FROM plan_stages WHERE plan_id=$1 ORDER BY ordinal',
      [g.req])).rows;
    assert.equal(keys.length, 2, 'a milestone was dropped rather than made unique');
    assert.equal(Number(keys[0].amount) + Number(keys[1].amount), 120000);
  });
});

test('a pair identical AS LOADED parks, even when the raw text differs', async (t) => {
  if (needDb(t)) return;
  // The twin test has to compare what will LOAD, not what the source says.
  // These two trim to the same title and so become one milestone in every field
  // — but on the raw strings they read as distinct, and the loader would have
  // suffixed them and loaded both. Every disagreement between raw and shaped
  // runs that way: toward inventing a milestone, whose amount is summed into
  // the debt and raises the floor a schedule may finish a job on.
  // (`mokawlon-3a` enumerated the collapsing families; `mokawlon-2f` found the
  // class.)
  await asPipeline(async () => {
    const f = await hire(6);
    source([agreement(f, {}, [
      { id: 'dup', title: 'دفعة', amount: 50000 },
      { id: 'dup', title: '  دفعة  ', amount: 50000 },
    ])]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 0, 'the pair was treated as two milestones');
    assert.equal((await one(
      'SELECT reason FROM migration_quarantine WHERE source_path=$1',
      [f.srcPath + '/plan/agreement'])).reason, 'plan_duplicate_stage');
  });
});

test('a mixed group parks on the identical pair inside it', async (t) => {
  if (needDb(t)) return;
  // A, A, B under one key. Asking whether the WHOLE group matches its first
  // entry answers no — so the document was not parked, and suffixing kept the
  // duplicated A as `dup` and `dup-2`, with the genuinely distinct B providing
  // the cover. The question is whether ANY two are the same. (`mokawlon-3a`.)
  await asPipeline(async () => {
    const f = await hire(7);
    source([agreement(f, {}, [
      { id: 'dup', title: 'أ', amount: 50000 },
      { id: 'dup', title: 'أ', amount: 50000 },
      { id: 'dup', title: 'ب', amount: 70000 },
    ])]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 0,
      'a mixed group loaded: the identical pair inside it was invented into two');
    assert.equal((await one(
      'SELECT reason FROM migration_quarantine WHERE source_path=$1',
      [f.srcPath + '/plan/agreement'])).reason, 'plan_duplicate_stage');
  });
});

// LB-6c. A schedule's creation, its acceptance and a milestone's last change each took the load's clock
// when the document gave none readable — `plan_open`'s default, `plan_accept`'s stamp, the insert's
// `now()` — and so did every photograph and every pending milestone, which the document never dates.
test('an undated schedule, acceptance or milestone move loads at the stand-in, never the load\'s clock — a pending milestone and a photograph too — and each that had a time to lose is flagged once (LB-6c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const f = await hire(8);
    source([agreement(f, { createdAt: undefined, acceptedAt: 'أمس' }, [
      { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid',
        photos: ['https://files.mokawlon.com/public/images/lb6c-1.webp'] },
      { id: 's2', title: 'العظم', amount: 120000, status: 'submitted', updatedAt: '2026-01-05 10:00:00.000' },
      { id: 's3', title: 'التشطيب', amount: 80000, status: 'approved', updatedAt: 'قبل يومين' },
      { id: 's4', title: 'التسليم', amount: 0 },
    ])]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 1, 'the schedule did not load: ' + JSON.stringify(out));
    assert.deepEqual(['plan_time_assumed', 'bad_date'].map((k) => out.flags.get(k) ?? 0), [4, 1],
      'the creation, the acceptance and the two moved milestones with no readable time; bad_date only for the '
      + 'milestone\'s words, which `legacy_updated_text` keeps — a schedule has no such column for its acceptance');
    const at = (c) => `to_char(${c} AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')`;
    const p = await one(`SELECT ${at('created_at')} AS created, ${at('accepted_by_contractor_at')} AS accepted,
                                accepted_total FROM project_plans WHERE request_id=$1`, [f.req]);
    assert.deepEqual([p.created, p.accepted, Number(p.accepted_total)], ['2000-01-01 00:00', '2000-01-01 00:00', 300000],
      'the creation and the acceptance at the stand-in, and the acceptance the same acceptance');
    const stages = (await db.query(
      `SELECT s.stage_key, s.status::text AS status, ${at('s.updated_at')} AS changed, s.legacy_updated_text AS raw,
              (SELECT ${at('e.at')} FROM plan_stage_events e WHERE e.stage_id = s.id) AS opened,
              (SELECT array_agg(${at('ph.added_at')} ORDER BY ph.ordinal) FROM plan_stage_photos ph
                WHERE ph.stage_id = s.id) AS photos
         FROM plan_stages s WHERE s.plan_id=$1 ORDER BY s.ordinal`, [f.req])).rows;
    assert.deepEqual(stages.map((s) => [s.stage_key, s.status, s.changed, s.raw, s.opened, s.photos]), [
      ['s1', 'paid', '2000-01-01 00:00', null, '2000-01-01 00:00', ['2000-01-01 00:00']],
      ['s2', 'submitted', '2026-01-05 10:00', '2026-01-05 10:00:00.000', '2026-01-05 10:00', null],
      ['s3', 'approved', '2000-01-01 00:00', 'قبل يومين', '2000-01-01 00:00', null],
      ['s4', 'pending', '2000-01-01 00:00', null, null, null],
    ], 'each milestone\'s last change and opening row, and the photograph');
  });
});

// A time no Firestore Timestamp holds — the year 0000, or one past 9999 — was handed to Postgres, which refused
// it and stopped the whole load; the schedule's `createdAt` first reached it in LB-6c, which reads it
// (mokawlon-2a's reviewer, R1). It reads as no time now, as one in words does.
test('a schedule\'s, an acceptance\'s, a milestone\'s or a due day\'s time that no Firestore Timestamp holds reads as no time and stops nothing: the stand-in, flagged, and a due day with none (LB-6c; mokawlon-2a\'s reviewer, R1)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const f = await hire(9);
    source([agreement(f, { createdAt: '0000-06-01', acceptedAt: '+010000-01-01T00:00:00Z' }, [
      { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid', updatedAt: '0000-06-01', dueAt: '0000-06-01' },
      { id: 's2', title: 'العظم', amount: 120000, status: 'submitted', updatedAt: '2026-01-05 10:00:00.000',
        dueAt: '+010000-01-01T00:00:00Z' },
      { id: 's3', title: 'التشطيب', amount: 80000, dueAt: '2026-02-01' },   // the CONTROL due day
    ])]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 1, 'the schedule did not load: ' + JSON.stringify(out));
    assert.deepEqual(['plan_time_assumed', 'bad_date'].map((k) => out.flags.get(k) ?? 0), [3, 1],
      'the creation, the acceptance and the paid milestone; bad_date for the milestone, whose raw text is kept');
    const at = (c) => `to_char(${c} AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')`;
    const p = await one(`SELECT ${at('created_at')} AS created, ${at('accepted_by_contractor_at')} AS accepted
                           FROM project_plans WHERE request_id=$1`, [f.req]);
    assert.deepEqual([p.created, p.accepted], ['2000-01-01 00:00', '2000-01-01 00:00'],
      'the creation and the acceptance at the stand-in');
    const stages = (await db.query(
      `SELECT s.stage_key, s.status::text AS status, ${at('s.updated_at')} AS changed, s.legacy_updated_text AS raw,
              s.due_at::text AS due
         FROM plan_stages s WHERE s.plan_id=$1 ORDER BY s.ordinal`, [f.req])).rows;
    assert.deepEqual(stages.map((s) => [s.stage_key, s.status, s.changed, s.raw, s.due]), [
      ['s1', 'paid', '2000-01-01 00:00', '0000-06-01', null],
      ['s2', 'submitted', '2026-01-05 10:00', '2026-01-05 10:00:00.000', null],
      ['s3', 'pending', '2000-01-01 00:00', null, '2026-02-01'],
    ], 'each milestone\'s last change and due day');
  });
});

// LB-6d. The status writes run `plan_recount`, and the one that leaves nothing unpaid on a schedule meeting its
// rule finishes the schedule, the hire, the request and the contractor's completed job. All four took the
// load's clock, and L3 refused the request it completed (mokawlon-2a's reviewer, LB-6c R4).
test('a schedule the load finds paid in full finishes its project at the last payment, else the stand-in — counted once each, the request completed as L3 expects — and one short of its rule finishes nothing (LB-6d)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const dated = await hire(10), undated = await hire(11), control = await hire(12);
    const cases = [dated, undated, control];
    // L3 holds `legacy_key` to the document's date, which `hire` leaves unset, and reads the request's document.
    // The undated one's says `open`, as a hired project's document often did: the hire moves it under way and
    // the schedule then finishes it, two steps L3 must expect in that order.
    for (const f of cases) {
      await db.query('UPDATE requests SET legacy_key = $2 WHERE id = $1', [f.req, f.srcPath.split('/').pop()]);
    }
    writeFileSync(join(dir, '__askedServices.jsonl'), cases.map((f) => JSON.stringify({
      path: f.srcPath, id: f.srcPath.split('/').pop(),
      data: { date: f.srcPath.split('/').pop(), status: f === undated ? 'open' : 'inProgress',
              serviceDetails: 'بناء عظم' },
    })).join('\n') + '\n');
    source([
      // The latest payment is not the last milestone, nor the last written.
      agreement(dated, {}, [
        { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid', updatedAt: '2026-01-05 10:00:00.000' },
        { id: 's2', title: 'العظم', amount: 120000, status: 'paid', updatedAt: '2026-02-05 10:00:00.000' },
        { id: 's3', title: 'التشطيب', amount: 80000, status: 'paid', updatedAt: '2026-01-20 10:00:00.000' },
      ]),
      agreement(undated, {}, [
        { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid', updatedAt: 'قبل يومين' },
        { id: 's2', title: 'العظم', amount: 120000, status: 'paid' },
        { id: 's3', title: 'التشطيب', amount: 80000, status: 'paid', updatedAt: '' },
      ]),
      // CONTROL: paid in full, but never accepted and below the hire's 300,000, so its rule is not met.
      agreement(control, { acceptedByContractor: false, acceptedAt: undefined }, [
        { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid', updatedAt: '2026-01-05 10:00:00.000' },
        { id: 's2', title: 'العظم', amount: 120000, status: 'paid', updatedAt: '2026-02-05 10:00:00.000' },
      ]),
    ]);
    const out = await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
    assert.equal(out.loaded, 3, 'the schedules did not load: ' + JSON.stringify(out));
    assert.deepEqual(['completed_by_schedule', 'plan_time_assumed', 'bad_date'].map((k) => out.flags.get(k) ?? 0),
      [2, 3, 1], 'the two schedules that finished, once each; the undated one\'s three payments; its words');
    const at = (c) => `coalesce(to_char(${c} AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'), '-')`;
    const rows = [];
    for (const f of cases) {
      rows.push((await db.query(`
        SELECT (SELECT ${at('completed_at')} FROM project_plans WHERE request_id = $1) AS plan,
               (SELECT ${at('completed_at')} FROM engagements WHERE request_id = $1) AS hire,
               (SELECT status::text || ' ' || ${at('completed_at')} FROM requests WHERE id = $1) AS request,
               (SELECT coalesce(string_agg(${at('completed_at')}, ','), 'none') FROM contractor_jobs_done
                 WHERE account_id = $2) AS job`, [f.req, f.co])).rows[0]);
    }
    assert.deepEqual(rows.map((r) => [r.plan, r.hire, r.request, r.job]), [
      ['2026-02-05 10:00', '2026-02-05 10:00', 'completed 2026-02-05 10:00', '2026-02-05 10:00'],
      ['2000-01-01 00:00', '2000-01-01 00:00', 'completed 2000-01-01 00:00', '2000-01-01 00:00'],
      ['-', '-', 'inProgress -', 'none'],
    ], 'each finish at the last payment, or the stand-in, never the load\'s clock; the control unfinished');
    // The whole answer, not a filtered line.
    const l3 = await requestsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.deepEqual([l3.ok, l3.counts?.checked, l3.detail ?? []], [true, cases.length, []],
      'L3 disagreed with a request the load completed, or with the control it did not');
  });
});

// LB-6e. `jobs` runs after `plans`, so a schedule the load finished has written its project's completed job by the
// time the contractor's list is read, and a record of the same project adds no row: one row, the schedule's, at
// its last payment, where the record's `completedAt` is the device's clock three minutes later. The record's title
// then replaces the trade the schedule's row took, since the owner chose the old title (the reviewer's F2), unless
// it holds a number, when the schedule's own stays.
const finishedAndListed = async (n, titleFor) => {
  const f = await hire(n);
  // A trade on the project, so the schedule's own title is that trade's label and not «مشروع»: a check
  // expecting «مشروع» on the schedule's row would otherwise pass by coincidence.
  await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, (SELECT min(id) FROM trades), 1)',
                 [f.req]);
  const key = f.srcPath.split('/').pop();
  await db.query('UPDATE requests SET legacy_key = $2 WHERE id = $1', [f.req, key]);
  source([agreement(f, {}, [
    { id: 's1', title: 'الأساسات', amount: 100000, status: 'paid', updatedAt: '2026-01-05 10:00:00.000' },
    { id: 's2', title: 'العظم', amount: 200000, status: 'paid', updatedAt: '2026-02-05 10:00:00.000' },
  ])]);
  await plans.run({ sql: db, dir, runId: await newRun(), log: () => {} });
  const before = (await db.query('SELECT title FROM contractor_jobs_done WHERE account_id = $1', [f.co])).rows
    .map((r) => r.title);
  await db.query("INSERT INTO migration_id_map (source_path, entity, entity_id) VALUES ($1,'accounts',$2)",
                 ['users/' + f.coPhone, f.co]);
  writeFileSync(join(dir, 'users.jsonl'), JSON.stringify({
    path: 'users/' + f.coPhone, id: f.coPhone,
    data: { wasCustomer: false,
            jobsDone: [{ id: f.cuPhone + '|' + key, title: titleFor(f), completedAt: '2026-02-05 10:03:00.000' }] },
  }) + '\n');
  const out = await jobs.run({ sql: db, dir, runId: await newRun(), log: () => {} });
  const { rows } = await db.query(
    `SELECT legacy_job_id = job_key($2) AS keyed, title,
            to_char(completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS at
       FROM contractor_jobs_done WHERE account_id = $1`, [f.co, f.req]);
  return { f, before, out, rows };
};
const l18Now = () => jobsMatchSource.run({ sql: db, dir, ran: new Set(['jobs']) });

test('a project the load finished that the contractor\'s list also records counts once, at the schedule\'s time, with the record\'s title, and L18 agrees and fires on the schedule\'s (LB-6e)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    // The order is the mechanism, and `load.mjs` enforces what the loader declares.
    assert.ok(jobs.after.includes('plans'), 'jobs may run before plans, and a record would then take the row first');
    const { f, before, out, rows } = await finishedAndListed(13, () => 'بناء عظم');
    assert.equal(before.length, 1, 'the finished schedule wrote no completed job');
    assert.notEqual(before[0], 'بناء عظم');
    assert.deepEqual([out.loaded, out.rows.jobs, out.rows.merged], [1, 0, 1], JSON.stringify(out));
    assert.deepEqual(rows.map((r) => [r.keyed, r.title, r.at]), [[true, 'بناء عظم', '2026-02-05 10:00']],
      'one row for the project, the schedule\'s, at its last payment, with the record\'s title');
    const agreed = await l18Now();
    assert.deepEqual([agreed.ok, agreed.detail], [true, ['1 completed-jobs list(s) in the export, 1 row(s) checked']],
      'L18 disagreed: ' + JSON.stringify(agreed));
    await db.query('SAVEPOINT arm');
    await db.query('UPDATE contractor_jobs_done SET title = $2 WHERE account_id = $1', [f.co, before[0]]);
    const faulted = await l18Now();
    assert.deepEqual([faulted.ok, faulted.detail.some((l) => /a job's title is not its record's/.test(l))], [false, true],
      JSON.stringify(faulted));
    await db.query('ROLLBACK TO SAVEPOINT arm');
  });
});

test('and a record whose title holds the customer\'s number leaves the schedule\'s own, registered as withheld, and L18 agrees (LB-6e)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const national = (f) => f.cuPhone.slice(4);
    const { f, before, out, rows } = await finishedAndListed(14, (g) => {
      const x = national(g);
      return `بناء، للتواصل 0${x.slice(0, 2)}\u00A0${x.slice(2, 5)}\u00A0${x.slice(5)}`;
    });
    assert.notEqual(before[0], 'مشروع', 'the schedule took no trade, so its own title proves nothing here');
    assert.deepEqual([out.rows.merged, rows.map((r) => [r.keyed, r.title, r.at])],
      [1, [[true, before[0], '2026-02-05 10:00']]], 'the schedule\'s row kept its title: ' + JSON.stringify(rows));
    assert.ok(!digitsOf(rows[0].title).includes(national(f)), 'the customer\'s number moved over');
    const { rows: parked } = await db.query(
      `SELECT split_part(source_path, '#', 2) AS at, coalesce(source_json::text, '') || ' ' || detail AS said
         FROM migration_quarantine WHERE reason = 'job_title_withheld' AND split_part(source_path, '#', 1) = $1`,
      ['users/' + f.coPhone]);
    assert.deepEqual(parked.map((r) => r.at), ['jobsDone[1].title'], 'the withheld title was not registered');
    assert.ok(!digitsOf(parked[0].said).includes(national(f)), 'the register kept the number');
    const agreed = await l18Now();
    assert.deepEqual([agreed.ok, agreed.detail], [true, ['1 completed-jobs list(s) in the export, 1 row(s) checked']],
      'L18 disagreed: ' + JSON.stringify(agreed));
  });
});

test('and a record\'s title longer than 200 on a finished schedule\'s row is cut to 200 and counted, and L18 agrees (LB-6e)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    // Firebase bounded no element's title, and the column refuses one past 200: uncut, the load would stop.
    const long = 'ح'.repeat(205);
    const { out, rows } = await finishedAndListed(15, () => long);
    assert.deepEqual([out.rows.merged, out.flags.get('field_truncated') ?? 0, rows.map((r) => r.title)],
      [1, 1, [long.slice(0, 200)]], JSON.stringify(out));
    const agreed = await l18Now();
    assert.deepEqual([agreed.ok, agreed.detail], [true, ['1 completed-jobs list(s) in the export, 1 row(s) checked']],
      'L18 disagreed: ' + JSON.stringify(agreed));
  });
});
