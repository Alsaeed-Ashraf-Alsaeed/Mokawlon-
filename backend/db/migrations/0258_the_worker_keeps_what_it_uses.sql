-- منصة مقاولون — the worker keeps the doors it actually opens, and loses the rest.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FUTURE HALF IS NOT A MIGRATION, and finding that out is why this file stands alone.
-- The event trigger `mokawlon_functions_not_public` revokes the blanket grant from PUBLIC,
-- `mokawlon_ro` and `mokawlon_app` on every new definer — and never from `mokawlon_worker`,
-- so every definer anybody writes joins the worker's set without a decision. The obvious fix
-- is one name in that trigger. It CANNOT BE DONE HERE: the trigger and its function are owned
-- by `postgres`, migrations run as the non-superuser `mokawlon_owner`, and `CREATE OR REPLACE`
-- on a function you do not own is refused 42501 `must be owner of function` (measured, by
-- writing that migration first and watching it roll back). So the name was added in
-- `sql/bootstrap.sql`, which reaches every database built from empty — every database that
-- exists today — and `schema-audit` gained a declared worker list, which is what holds the
-- property on any database bootstrap did not reach.
--
-- THIS FILE DRAINS THE PAST, and it is the half with the blast radius:
-- 77 definers the worker can execute today, of which 16 were granted by name and the other
-- 61 are there because nobody ever revoked the blanket default. What it keeps is the list
-- below; everything else is taken.
--
-- THE COUNT IS DELIBERATELY NOT WRITTEN HERE, and the first version of this header is why:
-- it said "22 kept, 55 revoked", which was true when it was typed and false one commit later
-- when `plan_role_of` joined the list. The machine-checked parts stayed consistent — the
-- assertion compares against `array_length(kept)` — so nothing went red and only a reader
-- would have been misled. `mokawlon-a0` caught it mid-audit by counting the catalogue and
-- getting 23 where the prose said 22. A number in prose beside a machine-checked list is a
-- second source of truth with no test under it; the remedy is to delete it, not to correct
-- it, because correcting it leaves the same trap for the next entry.
--
-- ## HOW THE KEPT LIST WAS DERIVED, because a list read off the code would be wrong
--
-- NOT by grepping `api/src/worker.ts`. Three reasons, each measured:
--
--   * THE ROLE IS WIDER THAN THAT FILE. `sql/bootstrap.sql:38` says `mokawlon_worker` is
--     "the outbox worker AND THE CRON JOBS". Most of the cron half is not written yet, so a
--     derivation from today's source silently treats an unwritten consumer as a
--     non-existent one.
--   * AN INNER DEFINER NEEDS NO GRANT. Inside a `SECURITY DEFINER` the executing role is the
--     function's owner, so a nested call never checks the worker's EXECUTE. Measured with a
--     control: with the worker revoked from an inner function, a direct call is refused
--     42501 and a call through an outer definer RUNS. A call-graph grep would over-grant,
--     and the over-grant would look justified.
--   * THE SUITES CONNECT AS THE WORKER TOO, in four files (`worker.db.test.ts`,
--     `uploads.db.test.ts` ×4, `push-delivery.db.test.ts`, `listing-write.db.test.ts`), and
--     those calls are part of the specification.
--
-- So it was derived by REVOKE-AND-RUN, the same instrument as the closed-set test: read the
-- needed set from WHAT BREAKS, not from what can be found by reading. All 77 revoked in a
-- scratch container, both suites run, every `permission denied for function` collected:
--
--     backend/db      1465 tests   1403 pass   62 fail
--     backend/api db   311 tests    294 pass   17 fail
--     distinct definers named                  17
--
-- AND THE RESULT INVERTED THE EXPECTED DIRECTION. Eight of the seventeen were NOT among the
-- sixteen granted by name — including `outbox_claim`, `outbox_ack` and `outbox_fail`, which
-- are the outbox loop itself. **Closing the default without this measurement would have
-- stopped the worker claiming, acknowledging or failing a single job.** That is the argument
-- for the instrument over the derivation, and it is why this file exists rather than a
-- one-line change to 0258.
--
-- ## THE SELECTION RULE, which is not symmetric (`mokawlon-a0`)
--
-- Revoke-and-run is blind in one direction: a door that is never called never breaks, and
-- "nothing failed when I revoked it" is an argument FOR revoking, never against. So the two
-- lists get opposite defaults:
--
--     needed-but-not-granted   -> GRANT, because the suite proved it
--     granted-but-never-used   -> REVOKE, and justify each exception here
--
-- The only exception taken is the cron half, named below.
--
-- ## THE ONE WITH MEASURED HARM: `otp_verify`, and it is not a tidiness argument
--
-- 0220 granted `otp_verify` `TO mokawlon_app, mokawlon_worker`. The second name does nothing
-- but widen a blast radius, and the width was measured (`mokawlon-a0`, reproduced
-- independently). A worker connection needs the victim's PHONE NUMBER and nothing else — no
-- pepper, no code, no access to the message:
--
--     CONTROL, the right code before any attack   -> {"outcome":"ok","attempts_remaining":4}
--     worker wrong-guess 1..5                     -> attempts_remaining 4,3,2,1,0
--     worker wrong-guess 6                        -> {"outcome":"too_many_attempts"}
--     THE VICTIM, with the CORRECT code           -> {"outcome":"too_many_attempts"}
--
-- The person holding the real code cannot sign in. `otp_issue` is the same class through the
-- cooldown: the worker asks for a code, and the real user is told to wait two minutes — on a
-- timer, the victim never receives one at all.
--
-- THIS AMENDS THE SENTENCE BATCH 30 WROTE. That batch argued the callerless doors were safe
-- because "each takes a proof, a secret pair, or is an idempotent recomputation". **"It takes
-- a proof" answers FORGERY. It does not answer SPENDING.** A metered door is defended by its
-- counter, and a second principal holding EXECUTE can spend the victim's counter without
-- ever satisfying the check — `otp_verify` by calling it WRONG on purpose, `otp_issue` by
-- calling it successfully. Ask of every door two questions: can this caller FORGE what it is
-- asked for, and can it SPEND something that belongs to somebody else?
--
-- The revoke costs nothing: revoke-and-run never reached `otp_verify` from the worker.
--
-- ## A2 IS A GROUP, and it is named so the next sign-in door knows which list it joins
--
-- The worker never signs anybody in. `otp_issue`, `otp_verify`, `otp_bind_account`,
-- `otp_account`, `session_start`, `session_rotate`, `signup_ticket_issue` and
-- `account_register` are the API's surface, and they are revoked together below rather than
-- one at a time, so the grouping survives as a rule instead of as eight decisions.

-- Up Migration

-- ---------------------------------------------------------------------------------------
-- WHAT THE WORKER KEEPS. Every one is here because something named it.
-- ---------------------------------------------------------------------------------------

-- THE OUTBOX LOOP. Held only by the blanket default until now, which is the finding above.
GRANT EXECUTE ON FUNCTION outbox_claim(integer, interval) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION outbox_claim_kinds(text[], integer, interval) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION outbox_ack(uuid) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION outbox_fail(uuid, text) TO mokawlon_worker;

-- PUSH DELIVERY: may this person be pushed, charge the ceiling, send one, retire a dead
-- device. `push_job` has no test that calls it AS THE WORKER, and it is kept deliberately —
-- it is the worker's own job by construction (0228) and the cron exception below covers it.
GRANT EXECUTE ON FUNCTION push_allowed(uuid, uuid) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION push_quota_take(uuid, integer, boolean) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION push_token_bury(text, text) TO mokawlon_worker;

-- THE SWEEPS — the cron half of the charter. `schema-audit` already declares that a sweep
-- the worker cannot execute is a sweep that never runs, and that test fails without these.
GRANT EXECUTE ON FUNCTION retire_expired_ads(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION retire_expired_listings(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION retire_expired_properties(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION owner_visibility_sweep(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION suspension_end_sweep(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION property_licence_sweep(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION session_expire_due(integer) TO mokawlon_worker;

-- UPLOADS: what nobody finished, what nobody references, and forgetting one.
GRANT EXECUTE ON FUNCTION uploads_stale(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION uploads_detached(integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION upload_forget(uuid) TO mokawlon_worker;

-- VERIFICATION: the scan the worker claims, and the two results it records.
GRANT EXECUTE ON FUNCTION verification_claim_scan(uuid, integer) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_record_scan(uuid, uuid, integer, boolean, boolean, text) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_record_registry(uuid, uuid, registry_outcome, text, text) TO mokawlon_worker;

-- AND THE PREDICATES POLICIES EVALUATE UNDERNEATH THE WORKER'S OWN READS. These are not
-- doors the worker opens; they are functions Postgres calls while deciding whether a row is
-- visible, so revoking them does not refuse a CALL — it makes a SELECT fail.
--
-- THIS CLASS IS WHY THE FIRST DRAFT OF THIS FILE WAS WRONG, and the mistake is instructive.
-- The revoke-and-run was the right instrument, but I extracted its result by grepping the
-- output for `permission denied for function`, and an RLS policy whose predicate the caller
-- may not execute does not fail that way — it fails as `the worker cannot read these at all:
-- project_plans`. I measured the PROJECTION of the failure set, not the set. The population
-- is now read from the catalogue instead of from an error spelling: every definer named in a
-- policy expression on a table the worker may SELECT. Measured: exactly one, `plan_role_of`.
GRANT EXECUTE ON FUNCTION app_is_moderator() TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION plan_role_of(uuid) TO mokawlon_worker;

-- ---------------------------------------------------------------------------------------
-- AND WHAT IT LOSES: everything else. Generated from the catalogue rather than typed, so the
-- list cannot drift from the population — and EXCEPT is the right shape here, because a
-- definer added between this file being written and being run must land on the REVOKE side.
-- ---------------------------------------------------------------------------------------
DO $$
DECLARE
  kept text[] := ARRAY[
    'outbox_claim(integer,interval)', 'outbox_claim_kinds(text[],integer,interval)',
    'outbox_ack(uuid)', 'outbox_fail(uuid,text)',
    'push_allowed(uuid,uuid)', 'push_quota_take(uuid,integer,boolean)', 'push_job(uuid)',
    'push_token_bury(text,text)',
    'retire_expired_ads(integer)', 'retire_expired_listings(integer)',
    'retire_expired_properties(integer)', 'owner_visibility_sweep(integer)',
    'suspension_end_sweep(integer)', 'property_licence_sweep(integer)',
    'session_expire_due(integer)',
    'uploads_stale(integer)', 'uploads_detached(integer)', 'upload_forget(uuid)',
    'verification_claim_scan(uuid,integer)',
    'verification_record_scan(uuid,uuid,integer,boolean,boolean,text)',
    'verification_record_registry(uuid,uuid,registry_outcome,text,text)',
    'app_is_moderator()', 'plan_role_of(uuid)'];
  taken int := 0;
  remaining int;
  fn text;
BEGIN
  FOR fn IN
    SELECT replace(p.oid::regprocedure::text, ' ', '')
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
       AND p.prorettype <> 'trigger'::regtype
       AND has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE')
       AND replace(p.oid::regprocedure::text, ' ', '') <> ALL (kept)
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM mokawlon_worker', fn);
    taken := taken + 1;
  END LOOP;

  -- THE ASSERTION IS ON THE FINAL STATE, NOT ON THE DELTA, and the first draft of this file
  -- got that wrong in a way worth recording. It asserted a fixed delta, measured on a database
  -- built BEFORE the `bootstrap.sql` fix, where 77 definers were worker-reachable. On a
  -- database built AFTER it, the event trigger has already taken the blanket grant at each
  -- CREATE, so only the by-name grants survive and the delta is far smaller — the
  -- migration would have aborted on a correct database for being correct.
  --
  -- A delta is a claim about where you started. The final state is a claim about where you
  -- are, it is the same on both paths, and it is the thing the next person actually wants to
  -- know. (Same shape as `correct != reaches existing state`, arriving from the other side:
  -- usually the from-empty path is the one that hides a defect; here it was the upgrade path
  -- the number was measured on.)
  SELECT count(*) INTO remaining
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
     AND p.prorettype <> 'trigger'::regtype
     AND has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE');
  IF remaining <> array_length(kept, 1) THEN
    RAISE EXCEPTION 'after the sweep the worker can execute % definers, but % are kept. '
      'Either a definer was added since this was measured and nobody decided which side it '
      'belongs on, or a kept entry no longer matches its signature.', remaining, array_length(kept, 1);
  END IF;
  RAISE NOTICE 'worker definer sweep: kept %, revoked % this run', array_length(kept, 1), taken;
END $$;
