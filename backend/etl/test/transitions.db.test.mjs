// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The ETL's witnesses of the migrated schema, against a database: verifier T on the triggers the migrations build, the text parse
// held to the catalogue, and the md5 of every function body an excuse in `src/transitions.mjs` was read from.
//
// MOVED, NOT WRITTEN (pathwalk D5a, the payment-plan removal; the owner, 27 Nov 2026: «the payemnt plan remove it»). These three
// lived in `test/load-plans.test.mjs`, the plans loader's own file, and were its only home (REVIEW-D B2a): deleting that file with
// the loader would have left every ETL suite green while T, the text witness and the body pins ran nowhere. They are schema-wide and
// never touched a plan, so they move here unchanged, with the harness that refuses to skip them silently; `package.json` `test:db`
// runs this file in the old one's place.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { triggersAsExpected } from '../src/verifiers.mjs';
import { scanMigrations } from '../src/trigger-scan.mjs';
import { NO_TRANSITION } from '../src/transitions.mjs';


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
let db = null, why = '';

/// A DATABASE IS REQUIRED UNLESS SOMEBODY SAYS OTHERWISE, and the default is that
/// way round on purpose. The first version had it inverted — `MK_DB_REQUIRED=1`
/// on the `test:db` script — and `mokawlon-e6` measured what that left open, in the
/// file this harness moved from:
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
    + 'the three checks below would have skipped and the run would have exited 0');
}

/// The reason, not its projection. `pg` rejects a refused connection with an
/// AggregateError whose own `.message` is the EMPTY STRING and whose reasons
/// live one per address it tried in `.errors`, so `err.message` printed, in the
/// plans loader's banner,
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
      + 'the three checks below would have skipped and the run would have exited 0. '
      + 'Unset DATABASE_URL to skip them deliberately, or point it at a database '
      + 'that is running.');
  }
});
after(async () => {
  await db?.end();
});

/// Skips LOUDLY: a silent pass here is a green with the mechanism absent.
function needDb(t) {
  if (db) return false;
  console.log(`NO DATABASE — the migrated schema's triggers are NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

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
  // Seventy-one and six planned until 0544 dropped the payment plan's `plan_stage_move` (pathwalk D5b); seventy-one again
  // from 0553's `listings_sold_round_resets` (goods PT1a), excused by name; seventy-two from 0568's `listings_met_wish_stays_closed`
  // (goods B10, the wanted half), excused by name; seventy-three from 0570's `properties_met_wish_stays_closed` (wanted properties),
  // excused by name; seventy-four from 0577's `accounts_deletion_recorded` (legal issue 28-a), excused by name.
  assert.deepEqual(r.counts, { onUpdateNeverInsert: 74, planned: 5, excused: 69 },
    'the seventy-four, five planned and sixty-nine excused by name');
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
  assert.equal(catalogue.length, 74, 'the control: the catalogue query found the set');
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
  // The twenty-eight functions the excuses name.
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
  trg_listings_void_deals: '3b60cedbf540940e6d0d2b62dd91fa7e', // 0434: + the notice to the person named; 0450: it opens the deal's chat; 0454: its title cut at a word, with «…»; 0561: a rental's notice says «استئجار»; 0568: a wanted post's says «تلبية» and «الطلب» (excuse re-read each time)
  trg_messages_immutable: '958ac33bcde268d9983910cf0a7885e9',
  trg_poster_first_name: 'c7227cd246ef0964418d65c2465770e3',
  trg_properties_reopen_deals: '66d7e0aff54bd982924fcfa27e5b4910', // 0424
  trg_properties_void_deals: 'bd2543eafe7eb430a9e2d75b719adf7c', // 0570: a wanted post's words, read from the deal's own offer_group in its RETURNING (VOIDS_DEAL re-read: it still voids only, tells only the person named, and tells nobody in ETL mode); 0434: + the notice to the person named; 0450: it opens the deal's chat; 0454: its title cut at a word, with «…» (excuse re-read each time)
  trg_rating_delta: '2d4d4bb51d8572af757695f072c77b7d',
  trg_report_closed_lets_held_photos_go: '960b26c992defd96b3acd278169eff3a',
  // 0507: a return to pending is told on its own, unread, naming the item; 0509: a new one rides the quarter hour's notice
  // only while it is unread. TELLS_AGAIN re-read 23 Nov 2026 after each and it holds as written: the body still returns at once
  // in ETL mode (`app_is_etl()`) and still writes only notices.
  // 0511: restated from 0509's text with one line changed (an INSERT whose `replaces` is set is told on its own); the first statement is still
  // `IF app_is_etl() THEN RETURN NULL`, which every excuse above rests on (re-read, then re-pinned).
  trg_submission_tells_moderators: '545f0142abcf977bdb93aa07058da560',
  // 0468, 0471, 0472: each writes only notices and returns at once in ETL mode (the excuses say so).
  // 0550: both re-pinned after re-reading TELLS_RESERVED and TELLS_ADVERT_SAVERS against it. Only the words changed, read from the
  // listing's `offer_group` in DECLARE (a read of NEW, as `kind_` and `on_` already were); the first statement is still
  // `IF app_is_etl() THEN RETURN NULL`, and the only write is still the notice.
  trg_advert_reserved_tells: '4511616cd5d089c97fffef02341f12ce',
  trg_saved_advert_tells_savers: 'db44790e8362e8f6ff6b19883a9611c2',
  // 0553: sets sold_quantity back to 0 when a good leaves sold; writes no other row and no notice (RESETS_SOLD_ROUND).
  trg_listings_sold_round_resets: '0db8afaef25ffa6c6d02ff60e506fa55',
  // 0568 (goods B10, the wanted half): refuses a met wanted post leaving «تم البيع», and writes nothing (REFUSES); it opens with the
  // load's bypass, and no loader writes `listing_deals`.
  trg_listings_met_wish_stays_closed: 'fd0af5e33d377ed8e6b5f22ba90c4528',
  // 0570 (wanted properties): the same for a property: refuses a met wanted property leaving «مغلق», and writes nothing (REFUSES);
  // it opens with the load's bypass, and no loader writes `property_deals`.
  trg_properties_met_wish_stays_closed: 'ccbfae1d24359f15107b9356b62c4d2a',
  // 0577 (legal issue 28-a): records an account's deletion as a data request; its first statement is
  // `IF app_is_etl() THEN RETURN NULL`, and the load writes no deletion (RECORDS_DELETION).
  trg_accounts_deletion_recorded: '81b18bb900a839ce92c7ee7a6d58e910',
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
  // 0552 (goods PT1e): both re-pinned after re-reading MARKS_CHATS against them. Only which chat of a good is 'agreed' changed (any
  // confirmed deal of the good not put back on sale since, not the latest one); in ETL mode the sync still tells nobody, and the
  // born-closed trigger still marks a chat opened later as it is inserted.
  advert_chats_sync: 'fd2a3708e339a82cd2eb99f256a07a8b', // 0450: a notice opens the chat it changed; 0454: its label cut at a word, with «…» (the 0447 excuses re-read each time: in ETL mode it still tells nobody)
  trg_conversation_born_closed: '3f70da10de42ec6385a208ff9534bbae',
  app_is_etl: '5441f5219aa8dff7c3e1a3d44ce67fe0',
  // 0546: it stores the effective city's region beside it (C7's `region=`); the excuse re-read: the photograph's own insert
  // still reads the city already loaded, and the region comes from that city.
  trg_portfolio_effective_city: '1c188ceaa8d81fd6ede21db564d3778d',
  trg_set_poster_first_name: '4de1e48fa758bc0e30a1196780aa4faa',
  trg_verification_badge: '8f38382325b557af525bcb6026c14fb2',
};
const RESTS_ON = [
  'CREATE TRIGGER contractor_portfolio_effective_city BEFORE INSERT OR UPDATE OF city_id, account_id, effective_city_id, effective_region_id ON public.contractor_portfolio FOR EACH ROW EXECUTE FUNCTION trg_portfolio_effective_city()',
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
