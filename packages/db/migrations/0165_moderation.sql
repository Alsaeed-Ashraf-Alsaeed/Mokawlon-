-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Suspension: what a moderator may do to an account, and to whom.
--
-- `data.dart:528` — the terms of use — already promises this:
-- «يحق للمنصة إيقاف حسابك وإدراجه ضمن قائمة الحسابات الموقوفة». The columns for
-- it arrived with `accounts` in 0020 and nothing has ever written them, so a
-- suspension today is a moderator remembering. This is the door.
--
-- NUMBERED HERE ON PURPOSE, AND IT CANNOT MOVE EARLIER. The suspension columns
-- live on `accounts` in 0020, so the obvious home is beside them — but a
-- `LANGUAGE sql` body is name-resolved when the function is CREATED, not when it
-- is called, and `accounts_conflict_arms` reads `conversations`, which does not
-- exist until 0140. Written any earlier, this file does not fail at run time; it
-- fails the migration. `account_suspend` also emits to the outbox, which arrives
-- in 0160 — that one would have survived an earlier number, because a plpgsql
-- body resolves its names at call time, which is exactly the kind of difference
-- that makes "it worked when I moved the other one" a bad guide.
--
-- So: after 0160, and before 0180, which is where the write surface this table
-- joins is declared and checked.

-- Up Migration

-- ---------------------------------------------------------------------------
-- account_moderation — what was done, by whom, and why
-- ---------------------------------------------------------------------------
-- The suspension columns on `accounts` answer one question: is this account
-- suspended now. They cannot answer "was it ever, and who decided", because
-- `account_unsuspend` clears them — so without this table, lifting a suspension
-- erases the evidence that it ever happened.
--
-- It is load-bearing rather than tidy. The conflict-of-interest bar below is
-- deliberately narrow, and it is only safe to be narrow BECAUSE a moderator's
-- call can be read back and reversed afterwards (`mokawlon-e6`). Take the
-- record away and the argument for the narrow bar goes with it.
CREATE TABLE account_moderation (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  -- RESTRICT, not CASCADE: a record that loses its subject is not a record.
  -- Decision L keeps a deleted account as a tombstone, so nothing hard-deletes
  -- one and this should never fire. It is here to say so where it can be
  -- tested rather than in a comment where it cannot.
  account_id uuid NOT NULL REFERENCES accounts ON DELETE RESTRICT,
  action     text NOT NULL CHECK (action IN ('suspend', 'unsuspend')),
  reason     text NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  -- The end date this action set, kept as it was decided rather than as it now
  -- stands: a suspension shortened later is two rows, not one rewritten.
  until      timestamptz,
  -- RESTRICT here too, and NOT NULL. A record that keeps who was suspended but
  -- can lose who suspended them is half a record: the whole point is catching a
  -- conflicted call after the fact, and that needs the moderator (`mokawlon-e6`).
  by_id      uuid NOT NULL REFERENCES accounts ON DELETE RESTRICT,
  -- THE ARMS TOO WEAK TO REFUSE ON, RECORDED INSTEAD OF IGNORED. Dropping
  -- "a complaint against the moderator" from the bar below stops immunity being
  -- bought, but it leaves the moderator a person has just complained about free
  -- to suspend them — retaliation, in exactly the case where it is most likely.
  -- A refusal would hand the immunity straight back, so the answer is visibility:
  -- these arms, and an outbox event the owner sees the same day (`mokawlon-2f`).
  --
  -- WHICH arms, not whether: an owner reading this back needs to know it was a
  -- complaint rather than a chat, and a bare boolean cannot say.
  --
  -- A FACT ABOUT THE MOMENT, NOT A LIVE VIEW. Written at the instant of the
  -- action and never recomputed: lifting the complaint months later must not
  -- silently unflag a suspension that WAS conflicted when it happened, which is
  -- exactly the history this table exists to keep (`mokawlon-e6`). The same
  -- append-only principle as the rest of the row.
  --
  -- AND IT MUST STAY CONSEQUENCE-FREE. Nothing keys off this column except the
  -- owner being told. The moment it auto-reverses, auto-escalates towards
  -- reversal, or tooling defaults to "undo this", a bad actor manufactures the
  -- conflict BEFORE misbehaving and it becomes a purchasable immunity behind a
  -- review step — the thing the narrow bar exists to avoid. What makes it safe
  -- today is that you cannot produce one without having earned a suspension
  -- first: no misbehaviour, no suspension, no flag (`mokawlon-e6`).
  conflicts  text[] NOT NULL DEFAULT '{}'
               CHECK (conflicts <@ ARRAY['complaint', 'report',
                                         'application', 'conversation']),
  at         timestamptz NOT NULL DEFAULT now(),
  CHECK (until IS NULL OR action = 'suspend')
);
CREATE INDEX account_moderation_subject ON account_moderation (account_id, at DESC, id);
CREATE INDEX account_moderation_actor   ON account_moderation (by_id, at DESC, id);
-- The owner's review queue: the calls a moderator made while in some conflict
-- with the person, which are allowed and are meant to be read back.
CREATE INDEX account_moderation_conflicted ON account_moderation (at DESC, id)
  WHERE cardinality(conflicts) > 0;

-- Appended by the two functions below and by nothing else. The reason is free
-- text a moderator wrote about a person, so analytics does not get it either.
-- The worker is named as well as the app, and not as a formality: a default
-- privilege grants every new table to both, so a REVOKE naming one role leaves
-- the other holding exactly what was taken away — the first of the three
-- findings 0180 was written to catch. 0180 refuses to apply if the worker holds
-- a write anywhere, so this is load-bearing rather than tidy.
REVOKE ALL ON account_moderation FROM mokawlon_ro, mokawlon_worker;
REVOKE INSERT, UPDATE, DELETE ON account_moderation FROM mokawlon_app;
CREATE TRIGGER account_moderation_append_only
  BEFORE UPDATE OR DELETE ON account_moderation
  FOR EACH ROW EXECUTE FUNCTION deny_change();

-- ---------------------------------------------------------------------------
-- accounts_related — is this moderator party to this person's affairs?
-- ---------------------------------------------------------------------------
-- Decision W: a moderator does not decide a case they are part of. Suspension
-- is its first caller; `verification_decide`, `report_resolve`, `complaint_decide`
-- and the review takedown take it when W is built, each with its own round.
--
-- EVERY ARM IS ONE-DIRECTIONAL, AND THE DIRECTION IS "THE MODERATOR ACTED".
-- The test that decides which arms exist is not how adversarial a relationship
-- looks, but whether the TARGET can create it on their own (`mokawlon-e6`).
-- Anything they can manufacture is suspension immunity for sale: do it to all
-- three moderators and nobody below the owner can touch you.
--
--   engagement    either way — it cannot form without the moderator's consent.
--                 `engagement_parties` holds a row per party naming its
--                 counterparty, so one direction of the lookup covers both.
--   review        either way — it cannot exist without a completed engagement.
--                 AND IT IS ALMOST ALWAYS REDUNDANT, WHICH MATTERS ONLY IF
--                 SOMEBODY LATER TIDIES. `reviews_check1` is
--                 `legacy OR engagement_id IS NOT NULL`, so an ordinary review
--                 carries an engagement — and the engagement arm above has
--                 already barred on it. This arm does independent work for
--                 LEGACY reviews alone: the migrated ones with no engagement
--                 row, which the Firebase import is full of. So the dependency
--                 runs one way. Engagement carries this; removing the engagement
--                 arm because "review covers it" would remove the one that does
--                 (`mokawlon-3a`, who found it by having to use a legacy review
--                 to isolate the arm at all).
--   complaint     only where the MODERATOR complained. `complaint_register`
--                 accepts a filing naming anyone by phone, so a complaint
--                 AGAINST a moderator is the target's own act, and counting it
--                 would hand out the immunity for the price of one filing.
--   report        only where the MODERATOR reported the target. The report
--                 button is one tap on any account, so the other direction is
--                 the purest manufacture of the set. This arm was missing from
--                 the first draft altogether, which bought nobody immunity but
--                 did let a moderator who had reported someone go on to suspend
--                 them (`mokawlon-e6`, `mokawlon-3a`).
--   application   only where the MODERATOR applied to the TARGET's request.
--                 The commercial stake is real (`mokawlon-2f`), but only in
--                 this half: a moderator who is also a customer has requests
--                 open, and the target bids on one in a single tap.
--   conversation  never. Anyone can open one against any moderator — and
--                 `conversations` carries party_low, party_high and created_at
--                 with no opener column, so the direction is not recoverable
--                 from the schema even where we would want it.
--
-- The conflicts a target CAN manufacture are answered by `account_moderation`,
-- by the owner's exemption when W lands, and by a suspension being reversible.
-- Not by a bar: a manufactured immunity is not fixable afterwards, and a
-- conflicted call is.
--
-- The complainant arm matches on the moderator's phone because that is what the
-- register stores; an account with no `phone` (legacy-only) simply does not
-- match, and such an account cannot sign in to reach this function at all.
--
-- SECURITY DEFINER because `complaints` is moderator-only and the answer is a
-- boolean rather than the row — the same reasoning as `app_is_moderator`.
--
-- EVERY REVOKE BELOW NAMES THE WORKER AND ANALYTICS, NOT JUST PUBLIC. A default
-- privilege grants EXECUTE on a new function to those roles too, so revoking
-- from PUBLIC alone leaves them holding it — the same trap as the table grant
-- above, and it was the suite rather than any reading that caught it: the
-- worker could call `moderation_bars`.
CREATE FUNCTION accounts_related(p_moderator uuid, p_subject uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_moderator = p_subject
      OR EXISTS (SELECT 1 FROM engagement_parties p
                  WHERE p.account_id = p_moderator AND p.counterparty_id = p_subject)
      OR EXISTS (SELECT 1 FROM reviews r
                  WHERE (r.rater_id = p_moderator AND r.subject_id = p_subject)
                     OR (r.rater_id = p_subject AND r.subject_id = p_moderator))
      OR EXISTS (SELECT 1 FROM complaints c
                  WHERE c.complainant_phone = (SELECT a.phone FROM accounts a
                                                WHERE a.id = p_moderator)
                    AND (c.against_id = p_subject
                         OR c.against_phone = (SELECT b.phone FROM accounts b
                                                WHERE b.id = p_subject)))
      OR EXISTS (SELECT 1 FROM reports rp
                  WHERE rp.reporter_id = p_moderator AND rp.reported_id = p_subject)
      OR EXISTS (SELECT 1 FROM applications ap JOIN requests q ON q.id = ap.request_id
                  WHERE ap.contractor_id = p_moderator AND q.customer_id = p_subject)
$$;
-- NOT GRANTED TO ANYBODY. Every caller is a definer running as the owner —
-- `account_suspend`, `account_unsuspend` and `moderation_bars` — so the app
-- never needs to reach it, and reaching it would let any signed-in caller ask
-- whether two arbitrary accounts have a job, a review, a complaint, a report or
-- a quote between them. That is the conflict graph `moderation_bars` is
-- carefully scoped not to hand out, available in one call. The grant was here
-- and the standing definer audit is what made me look at it.
REVOKE ALL ON FUNCTION accounts_related(uuid, uuid) FROM PUBLIC, mokawlon_app,
                                                         mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- Decision W on the register: who may not decide, and what happens when nobody may
-- ---------------------------------------------------------------------------
-- The other three doors call `accounts_related` directly. This one cannot, for
-- a reason that is about the register rather than about W: a complainant NEED
-- NOT HAVE AN ACCOUNT. That is the point of a public complaints door, and
-- `accounts_related` takes two account ids. Written id-first, an unregistered
-- complainant is related to nobody BY CONSTRUCTION — so the least-protected
-- person in the register would be exactly the one it exists for
-- (`mokawlon-2f`).
--
-- So the complainant is resolved PHONE-FIRST, and "by phone" means every arm a
-- phone can express, not just identity (`mokawlon-e6`). For somebody with an
-- account, `accounts_related` covers everything. For somebody without one, the
-- only moderator-created tie that CAN exist is a complaint the moderator filed
-- naming that number — the register is keyed by phone, so that arm survives
-- where the others cannot be computed. Covering identity alone would silently
-- no-op for precisely the unregistered complainants.
--
-- The subject is checked by id AND by `against_phone`, so a number that has been
-- released cannot quietly drop an arm (`mokawlon-2f`).
--
-- Direction as everywhere else: `p_moderator` is always the FIRST argument, so
-- only arms the MODERATOR created can bar. Reversed, a complainant could veto
-- their own case by naming a moderator in it.
CREATE FUNCTION complaint_conflict(p_moderator uuid, p_case uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM complaints c WHERE c.id = p_case AND (
         accounts_related(p_moderator, c.against_id)
      OR accounts_related(p_moderator,
           (SELECT a.id FROM accounts a WHERE a.phone = nullif(c.against_phone, '')))
      OR accounts_related(p_moderator,
           (SELECT a.id FROM accounts a WHERE a.phone = c.complainant_phone))
      -- THE PHONE-ONLY ARM, ON BOTH PARTIES. A complaint this moderator filed
      -- naming that number. Computable whether or not the person ever
      -- registered, and for an unregistered one it is the whole computable
      -- surface — the account arms above resolve to NULL and fire on nothing.
      --
      -- It is needed on the AGAINST side as well as the complainant's, and that
      -- side is the likelier one, because a complaint IS against somebody
      -- (`mokawlon-e6`). Missing it does double damage: the door un-bars a
      -- conflicted moderator, AND `complaint_has_decider` counts them as an
      -- available decider — a phantom decider, which hides the case from the
      -- very list that exists to surface it.
      OR EXISTS (SELECT 1 FROM complaints m
                  WHERE m.complainant_phone = (SELECT a.phone FROM accounts a
                                                WHERE a.id = p_moderator)
                    AND m.against_phone IN (c.complainant_phone,
                                            nullif(c.against_phone, ''))
                    AND m.id <> c.id)
    ))
$$;
REVOKE ALL ON FUNCTION complaint_conflict(uuid, uuid) FROM PUBLIC, mokawlon_app,
                                                           mokawlon_worker, mokawlon_ro;

-- Is there NOBODY left who may decide this case? The permit below turns on it,
-- so it carries an existence clause and that clause is not decoration: "every
-- live moderator is barred" is a universal, and a universal over an empty set is
-- TRUE — with no live moderators at all it would permit a conflicted decision on
-- a regulated artefact, fired by their ABSENCE (`mokawlon-e6`). Unlike
-- `moderation_bars` there is no moderator gate in front of this predicate to
-- guarantee the set is non-empty, so here the guard is reachable and load-bearing.
-- Is there anybody at all who MAY decide this case? One predicate, because two
-- artefacts need it and they must not drift — but they need it differently, and
-- the difference is exactly one row.
--
-- DECISION AH ADDED A SECOND SUCH DIFFERENCE, one row further in, and it is an
-- ARGUMENT rather than a second function for the reason the paragraph above
-- gives. A fork here would be worse than the ordinary copy-paste case: two
-- bodies that must agree on everything EXCEPT the platform row cannot be pinned
-- by equality at all, because the guard would have to encode the exception, so
-- a test becomes the only thing holding them together (`mokawlon-3a`).
--
-- AND THIS REPOSITORY HAS RULED AGAINST A CALLER-PASSED BOOLEAN ON A SAFETY
-- FUNCTION, so the distinction is written down rather than left for the next
-- reader to find the rule and wonder (`mokawlon-2f`). `otp_issue` took one, it
-- skipped the cooldown and the daily cap, the fix removed the argument, and
-- 0020's test pins that its identity arguments contain no boolean. The
-- difference: that flag let the caller ASSERT A FACT ABOUT THE WORLD — this
-- number is a demo number — which is not the caller's to assert. This one
-- selects WHICH QUESTION IS BEING ASKED, and the caller is entitled to that
-- because the permit and the safety net genuinely ask different questions.
--
-- NO DEFAULT, and each reason is independent. A default would drop the argument
-- out of the null probe's population, which is the first
-- `pronargs - pronargdefaults` positions of every definer — and the NULL runs
-- the dangerous way, since a NULL matching nothing returns FALSE and the
-- permit's `AND NOT complaint_has_decider(...)` then reads TRUE, loosening the
-- one door the existence clause below exists to hold. It would also let the two
-- call sites in 0130's suite keep compiling while silently exercising only the
-- default path, in the test whose whole subject is the empty-set edge. And
-- nothing pins arity by itself: both volatility loops key on `proname` and the
-- schema-audit census is `DISTINCT proname`, so an overload collapses to one
-- row and is invisible. 0165's suite pins the identity arguments instead.
--
-- The JOIN is total: `moderators.account_id` is a foreign key to `accounts`, so
-- it drops nobody and this reads the FACT rather than the membership.
CREATE FUNCTION complaint_has_decider(p_case uuid, p_exclude_platform boolean)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators m
                   JOIN accounts a ON a.id = m.account_id
                  WHERE m.revoked_at IS NULL
                    AND NOT (p_exclude_platform AND a.is_platform)
                    AND NOT complaint_conflict(m.account_id, p_case))
$$;
REVOKE ALL ON FUNCTION complaint_has_decider(uuid, boolean) FROM PUBLIC, mokawlon_app,
                                                        mokawlon_worker, mokawlon_ro;

-- THE PERMIT CARRIES THE EXISTENCE CLAUSE AND THE SAFETY NET MUST NOT, and that
-- is the whole of the difference between them (`mokawlon-e6`).
--
-- The permit answers "may this BARRED moderator decide anyway?". With no live
-- moderators there is nobody to permit, so the existence clause is required —
-- without it, "every live moderator is barred" is a universal over an empty set,
-- vacuously TRUE, and a conflicted decision on a regulated artefact would be
-- allowed by the ABSENCE of moderators.
--
-- The view answers "can ANYBODY act on this case?". With no live moderators the
-- answer is emphatically no — the case is MORE stuck, not less, and its clock is
-- still running. Inheriting the permit's existence clause would hide exactly the
-- case that most needs the owner, so the safety net goes silent at the moment it
-- matters. Same edge, opposite fix, because the two ask different questions.
--
-- They diverge on one row and it is the test that proves the view is not merely
-- the permit: zero moderators with an open case — permit FALSE, view TRUE, both
-- correct at once.
CREATE FUNCTION complaint_undecidable(p_case uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators WHERE revoked_at IS NULL)
     -- FALSE: the permit counts the platform. It asks whether a BARRED moderator
     -- may decide anyway, and the answer is yes only when literally nobody else
     -- can — so an unmarked platform account is a reason to refuse. Decision AH
     -- therefore TIGHTENS this arm rather than loosening it.
     AND NOT complaint_has_decider(p_case, false)
$$;
REVOKE ALL ON FUNCTION complaint_undecidable(uuid) FROM PUBLIC, mokawlon_app,
                                                        mokawlon_worker, mokawlon_ro;

-- AN OPEN CASE NOBODY MAY DECIDE, WITH ITS CLOCK.
--
-- A FUNCTION AND NOT A VIEW, for the reason `moderation_bars` is one: it reads
-- `moderators` and `complaints`, which the app role cannot see, so an invoker
-- view returns zero rows for everybody and reads as an all-clear — and 0190
-- refuses to apply with any view that runs as its owner. That rule stayed
-- absolute rather than growing its first exception, and it caught this the
-- moment it was written as a view.
--
-- NOT self-scoped, unlike `moderation_bars`, and deliberately: "nobody can
-- decide this case" is a fact about the CASE, not a graph of who is tied to
-- whom. It names no moderator and no relationship, so it needs neither the
-- scoping nor the owner marker that the cross-moderator bar map would. This is the load-bearing half
-- of the SLA protection, and not by preference: a refusal RAISEs, which rolls
-- the transaction back and takes any outbox row with it — the same reason the
-- moderation record cannot hold a refusal. So there is no emit-at-refusal to be
-- had, and an untouched case would surface only when somebody walked into the
-- bar. A standing view answers it on the clock's own schedule instead: the sweep
-- that already watches `due_at` should read this.
--
-- The signal is an ASSIGNMENT PROBLEM, not an alarm, and the wording matters
-- (`mokawlon-3a`). On suspension, "every live moderator is barred" means somebody
-- bought immunity. Here it arises from ordinary business ties with no adversary —
-- three moderators who have each worked with one of two parties — and barring on
-- either party roughly doubles the rate, so it will happen in normal operation.
-- An alarm that cries wolf on normal operation stops being read.
CREATE FUNCTION complaints_no_decider()
RETURNS TABLE (case_number text, registered_at timestamptz, due_at timestamptz,
               status complaint_status)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  -- Returns nothing rather than raising, as `moderation_bars` does: a queue
  -- asking what is stuck, from a session that has not elevated, is an empty
  -- screen and not an error.
  IF NOT app_is_moderator() THEN RETURN; END IF;
  RETURN QUERY
    SELECT c.case_number, c.registered_at, c.due_at, c.status
      FROM complaints c
      JOIN complaint_statuses s ON s.status = c.status
     -- NOT `complaint_undecidable`: see above. A case with no live moderators at
     -- all belongs here, and the permit's existence clause would exclude it.
     --
     -- THOUGH NOT OBSERVABLY, THROUGH THIS FUNCTION, and that is worth writing
     -- down rather than discovering twice. `app_is_moderator()` joins
     -- `moderators` and requires a live one, so in the exact state these two
     -- predicates disagree about — zero live moderators — this returns empty to
     -- EVERY caller and the choice cannot be seen from here.
     --
     -- AND THAT IS ABSOLUTE, NOT MERELY PRACTICAL (`mokawlon-3a`, who attacked it
     -- rather than taking it). The obvious seam is that this function checks the
     -- gate and runs the query as two plpgsql statements, so a revocation
     -- committing between them would pass the gate and then find zero live
     -- moderators — the unreachable state, reached. Measured: across TOP-LEVEL
     -- statements the gate does see such a change, so the ingredient is real. But
     -- within one invocation this function and both inner calls are STABLE, so
     -- they resolve against the calling statement's single snapshot and cannot
     -- disagree. The race does not exist, so the equivalence is a property of the
     -- code rather than of timing. Measured: swapping
     -- this for `complaint_undecidable` is an EQUIVALENT mutant and cannot be
     -- killed through this door. It stays the correct predicate, because a
     -- function should not lean on its own caller's gate for an invariant; but
     -- the artefact that actually covers that row is
     -- `complaints_undecided_alert`, which gates on `app_is_system()` with no
     -- `moderators` join and asks the predicate its OWN way. That call is the
     -- one with a test and a mutation on it. (It was "carries its own copy" here
     -- until decision AH, which was loose then and would be wrong now: there is
     -- one body, and the alert differs by the argument it passes.)
     --
     -- FALSE, deliberately, rather than by inheriting a default. This list
     -- answers "can ANYBODY act on this case?", and the platform can, so it is
     -- not on the list. Its difference from the permit is already the subject of
     -- a test; a third reading of "stuck" bolted on here would make that test
     -- ambiguous, and AH did not ask for one.
     WHERE s.is_open AND NOT complaint_has_decider(c.id, false);
END $$;
REVOKE ALL ON FUNCTION complaints_no_decider() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION complaints_no_decider() TO mokawlon_app;

-- A VIEW IS PULL, AND THE CLOCK IS NOT. `complaints_no_decider()` computes when
-- somebody asks and does nothing when nobody does — and the whole reason the
-- deadlock path exists is an SLA that runs whether or not anyone is looking. A
-- list nobody reads is a light nobody is standing in front of, and its failure
-- is the silent kind: no error, no row, a queue quietly past due (`mokawlon-3a`).
--
-- So the worker pushes. Same footing as the expiry sweeps, gated by
-- `app_is_system()` because its authority is the worker's own login rather than
-- a string. Deduped per case per DAY: a stuck case is worth saying again
-- tomorrow, and worth saying only once today.
--
-- Returns how many it raised, so a run that emits nothing is distinguishable
-- from a run that did not happen.
CREATE FUNCTION complaints_undecided_alert() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE raised int := 0; r record; platform jsonb;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the worker raises these' USING ERRCODE = '42501';
  END IF;
  -- DECISION AH GAVE THIS AN ADDRESSEE. It had none: the payload said which case
  -- and when it was due, and nothing said who to wake. Computed once rather than
  -- per row, since it is the same answer for every case in the sweep.
  --
  -- `deleted_at IS NULL` here and not in the predicate above, which is a real
  -- asymmetry and not an oversight: a deleted account cannot be notified, but
  -- whether it still counts as a decider is a separate question this decision
  -- was not asked. Empty array rather than NULL, so a worker reading the payload
  -- distinguishes "nobody marked" from "field absent".
  SELECT coalesce(jsonb_agg(a.id ORDER BY a.id), '[]'::jsonb) INTO platform
    FROM accounts a WHERE a.is_platform AND a.deleted_at IS NULL;
  -- TRUE: the safety net EXCLUDES the platform, and this is the one call that
  -- does. It asks "does the owner need to know?", and the answer is yes the
  -- moment the ORDINARY bench is deadlocked — even though the platform account
  -- could decide it, because that IS the case arriving on their desk. So this
  -- fires MORE often after AH, not less, which is the tell that a wrong silence
  -- is being removed rather than a guard added.
  --
  -- The silence was not introduced by AH; AH revealed it. The owner's accounts
  -- are already the bench, so once they are seeded this predicate counts them
  -- and goes quiet for everything. Today there is no moderators loader, so the
  -- state is unreachable and the bug is LATENT — which is why the exclusion
  -- ships ahead of the loader that would arm it (`mokawlon-e6`).
  FOR r IN SELECT c.id, c.case_number, c.due_at
             FROM complaints c
             JOIN complaint_statuses s ON s.status = c.status
            WHERE s.is_open AND NOT complaint_has_decider(c.id, true)
  LOOP
    -- A ROLLING 24 HOURS, NOT A CALENDAR DAY (`mokawlon-3a`). Keyed on the date,
    -- a case stuck at 23:59 alerts again at 00:01 — twice in two minutes, then
    -- silence for a day. The intent is "worth saying once today and again
    -- tomorrow", and the calendar boundary is the easy way to not get it.
    --
    -- AND THE WINDOW RESTS ON OUTBOX RETENTION. Nothing purges `outbox` today —
    -- delivered rows are retained by status and `done_at` — so "when did we last
    -- say this" is answerable. An outbox grows without bound, so a purge is the
    -- normal eventual addition, and the day one lands this window silently
    -- shortens to whatever it keeps: the alert gets NOISIER as the table gets
    -- older, which is the opposite of how a bug usually announces itself. So
    -- they are bound: a retention job must keep `complaint.no_decider` rows for
    -- at least a day, or this window moves off the outbox.
    --
    -- Two statements rather than `IF NOT EXISTS (...) AND outbox_emit(...)`:
    -- PostgreSQL does not promise to short-circuit AND, and the right-hand side
    -- of that one WRITES.
    IF EXISTS (SELECT 1 FROM outbox o
                WHERE o.event_type = 'complaint.no_decider'
                  AND o.aggregate_id = r.id::text
                  AND o.created_at > now() - interval '24 hours') THEN
      CONTINUE;
    END IF;
    -- MICROSECOND RESOLUTION, AND THAT IS NOT COSMETIC. At second resolution two
    -- sweeps in the same second mint the SAME key, so `ON CONFLICT DO NOTHING`
    -- suppresses the second — and the window above stops being the thing that
    -- dedups. Measured: with the window removed, a test asserting "the second
    -- sweep stays quiet" still passed, on the key collision alone. The key is a
    -- uniqueness token and the window is the policy; keep them separable, or
    -- neither one is under test.
    IF outbox_emit('complaint.no_decider', 'complaint', r.id::text,
                   'nodecider:' || r.id::text || ':'
                     || to_char(clock_timestamp(), 'YYYY-MM-DD"T"HH24:MI:SS.US'),
                   jsonb_build_object('case', r.case_number, 'due', r.due_at,
                                      'to', platform))
       IS NOT NULL THEN
      raised := raised + 1;
    END IF;
  END LOOP;
  RETURN raised;
END $$;
REVOKE ALL ON FUNCTION complaints_undecided_alert() FROM PUBLIC, mokawlon_app, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- accounts_conflict_arms — the other half, which records rather than refuses
-- ---------------------------------------------------------------------------
-- Exactly the arms `accounts_related` leaves out because the TARGET can create
-- them: a complaint or a report they filed naming the moderator, an application
-- either way, any conversation between them. Each is a real conflict and none
-- can be a bar, because a bar the target can trigger is immunity they can buy.
--
-- So this answers a different question. `accounts_related` decides whether the
-- action happens; this decides whether the owner is told it did.
--
-- Only OPEN complaints and UNRESOLVED reports count: a complaint closed two
-- years ago is not a live conflict, and counting it would flag every moderator
-- who has ever been complained about, which is noise rather than signal.
--
-- The application arm reads either way although the bar already refuses the
-- moderator-applied direction, so in practice it can only ever fire for the
-- target-applied one. Written symmetrically anyway, so a reader does not have to
-- work out which of the two rules wins (`mokawlon-2f`).
CREATE FUNCTION accounts_conflict_arms(p_moderator uuid, p_subject uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(arm ORDER BY arm), '{}')
    FROM (
      SELECT 'complaint'::text AS arm
       WHERE EXISTS (SELECT 1 FROM complaints c
                      WHERE c.closed_at IS NULL
                        AND c.complainant_phone = (SELECT a.phone FROM accounts a
                                                    WHERE a.id = p_subject)
                        AND (c.against_id = p_moderator
                             OR c.against_phone = (SELECT b.phone FROM accounts b
                                                    WHERE b.id = p_moderator)))
      UNION ALL
      SELECT 'report'
       WHERE EXISTS (SELECT 1 FROM reports rp
                      WHERE rp.reporter_id = p_subject AND rp.reported_id = p_moderator
                        AND rp.resolved_at IS NULL)
      UNION ALL
      SELECT 'application'
       WHERE EXISTS (SELECT 1 FROM applications ap JOIN requests q ON q.id = ap.request_id
                      WHERE ap.status = 'pending'
                        AND ((ap.contractor_id = p_subject   AND q.customer_id = p_moderator)
                          OR (ap.contractor_id = p_moderator AND q.customer_id = p_subject)))
      UNION ALL
      SELECT 'conversation'
       WHERE EXISTS (SELECT 1 FROM conversations v
                      WHERE v.party_low  = least(p_moderator, p_subject)
                        AND v.party_high = greatest(p_moderator, p_subject))
    ) fired
$$;
-- Not granted to the app: nothing outside these two doors asks it, and a caller
-- who could ask it could read whether two strangers have ever spoken.
REVOKE ALL ON FUNCTION accounts_conflict_arms(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- account_suspend — a moderator stops an account, with a reason and a record
-- ---------------------------------------------------------------------------
CREATE FUNCTION account_suspend(p_account uuid, p_reason text,
                                p_until timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
        reason text := btrim(coalesce(p_reason, ''));
        subject accounts%ROWTYPE;
        logged uuid; arms text[];
BEGIN
  -- What `verification_decide` requires: not the moderator list, but a live
  -- elevation on THIS session. A taken-over number gets a session and no
  -- elevation, and cannot reach this.
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF length(reason) < 3 THEN
    RAISE EXCEPTION 'a suspension is recorded with its reason' USING ERRCODE = '22023';
  END IF;
  IF p_until IS NOT NULL AND p_until <= now() THEN
    RAISE EXCEPTION 'a suspension that has already ended suspends nothing'
      USING ERRCODE = '22023';
  END IF;

  -- One lock order for every path that touches an account: `accounts` first.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF subject.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a deleted account is not suspended' USING ERRCODE = '23514';
  END IF;

  -- DECISION AC, AS THE BUILD STANDS UNTIL THE OWNER ANSWERS: no moderator is
  -- suspended. The second half of what was asked — nobody suspends the owner's
  -- account — falls out of this one predicate, because the owner is enrolled as
  -- a moderator (decision E, answered "both are mine"). Self-suspension falls
  -- out too: the caller is already a moderator to be here.
  --
  -- THAT SECOND HALF RIDES ON A PROXY, AND THE PROXY IS HELD BY A GRANT
  -- (`mokawlon-3a`). Owner-ness is the fact; live moderator membership is the
  -- stand-in. They come apart the moment somebody can revoke the owner's
  -- `moderators` row and then suspend them — two steps, each allowed. Today
  -- that sequence is unreachable: 0020 revokes INSERT, UPDATE and DELETE on
  -- `moderators` from the app role, so no API caller can revoke anybody. The
  -- test holds the app to NO privilege on that table at all, so a future grant
  -- — or a moderator-management definer, which would route around the grant —
  -- goes red here. That was written as "the moment to give the owner a durable
  -- marker of their own instead of this proxy, and not before" — and DECISION AH
  -- is that moment arriving from the other direction: the owner asked for the
  -- marker before the grant forced it.
  --
  -- SO THERE ARE TWO ARMS NOW, and the platform one is FIRST and independent.
  -- Not a replacement: AC is still unanswered, so the moderator refusal stands as
  -- built. But if AC is later answered "moderators may suspend each other", that
  -- arm goes and this one must survive alone — which is the whole difference
  -- between a durable marker and a second proxy. The test that proves it is the
  -- one where a platform account carries NO `moderators` row at all and is still
  -- refused; if it only refuses while the row exists, this arm is inert and the
  -- proxy never left (`mokawlon-e6`).
  IF subject.is_platform THEN
    RAISE EXCEPTION 'the platform''s own account is not suspended'
      USING ERRCODE = '42501';
  END IF;
  --
  -- `revoked_at IS NULL`, deliberately: a moderator taken off the list is not
  -- a moderator, and any wider reading leaves an ex-moderator permanently
  -- unsuspendable.
  IF EXISTS (SELECT 1 FROM moderators m
              WHERE m.account_id = p_account AND m.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'a moderator is not suspended; take them off the list first'
      USING ERRCODE = '42501';
  END IF;

  -- Decision W. The wording routes rather than refuses: with three moderators,
  -- an unrelated one can always act, and the caller should read this as "not
  -- yours" rather than as "cannot be done" (`mokawlon-2f`).
  IF accounts_related(me, p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  -- A SECOND SUSPENSION AMENDS THE FIRST, AND THAT IS A CHOICE. Extending on
  -- new evidence is a real need, and refusing would force an unsuspend first —
  -- which makes the account live again for a moment and leaves the record
  -- reading "lifted, then suspended" for what was one decision to extend. The
  -- mirror below is current state; the record is `account_moderation`, and it
  -- keeps every actor, reason and end date, so a second moderator changing the
  -- first's wording is visible rather than silent. An amendment clears the same
  -- two refusals as the original, so it cannot be made by somebody who could not
  -- have suspended them at all.
  --
  -- Note what that permits: a SHORTER `until` on a second suspension is a lift
  -- in everything but name, and `p_until = NULL` turns a fixed term into an
  -- indefinite one. Both are allowed, because whoever does either had to clear
  -- the bar a lift clears.
  --
  -- WHICH MAKES ONE READING OF THE RECORD WRONG. Neither writes an 'unsuspend'
  -- row, so asking "was this account ever let back in?" by scanning for
  -- action = 'unsuspend' answers no when a suspension was shortened to nothing.
  -- The state is right and the record is complete; it is the reading that is the
  -- hazard. The effective state is the mirror, or the latest row. 'unsuspend'
  -- means somebody lifted it explicitly, NOT that a suspension ended.
  -- (`mokawlon-2f` asked for this to be decided rather than left as behaviour,
  -- and then found the consequence.)
  UPDATE accounts
     SET suspended_at = now(), suspended_until = p_until,
         suspended_by = me, suspension_reason = left(reason, 500)
   WHERE id = p_account;

  -- A suspension that leaves the sessions alive is a notice, not a suspension.
  UPDATE sessions SET revoked_at = now(), revoked_reason = 'suspended'
   WHERE account_id = p_account AND revoked_at IS NULL;

  INSERT INTO account_moderation (account_id, action, reason, until, by_id, conflicts)
  VALUES (p_account, 'suspend', left(reason, 500), p_until, me,
          accounts_conflict_arms(me, p_account))
  RETURNING id, conflicts INTO logged, arms;

  -- The reason is free text a moderator wrote about a person, so it does not
  -- travel in a payload that ends up in a push notification: the event carries
  -- the record's id and the worker reads the row.
  --
  -- THE WORKER'S WORDING IS NEUTRAL, and that is not politeness. Every arm of
  -- `conflicts` is one the target can create, so "your moderator may be
  -- retaliating" is itself the manufacturable payload: complain about a
  -- moderator, misbehave, and collect a message telling the owner their
  -- moderator is suspect. It reads "this suspension coincides with a live
  -- cross-relationship — review". The direction that would actually tell
  -- retaliation from manufacture is not recoverable until suspension has a queue
  -- screen carrying an opened-at instant (`mokawlon-e6`).
  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'suspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $$;
REVOKE ALL ON FUNCTION account_suspend(uuid, text, timestamptz) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_suspend(uuid, text, timestamptz) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- account_unsuspend — and the reason a lapse is not the same thing
-- ---------------------------------------------------------------------------
-- A suspension with an end date lapses on its own: `account_is_suspended` reads
-- false the moment `suspended_until` passes, and the person signs in again with
-- nobody lifting anything. This function is for ending one EARLY, and for
-- tidying the columns a lapse leaves behind — which is why it accepts an
-- account whose suspension has already run out.
CREATE FUNCTION account_unsuspend(p_account uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
        reason text := btrim(coalesce(p_reason, ''));
        subject accounts%ROWTYPE;
        logged uuid; arms text[];
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF length(reason) < 3 THEN
    RAISE EXCEPTION 'lifting a suspension is recorded with its reason'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF subject.suspended_at IS NULL THEN
    RAISE EXCEPTION 'this account is not suspended' USING ERRCODE = '23514';
  END IF;
  IF accounts_related(me, p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  UPDATE accounts
     SET suspended_at = NULL, suspended_until = NULL,
         suspended_by = NULL, suspension_reason = NULL
   WHERE id = p_account;

  INSERT INTO account_moderation (account_id, action, reason, by_id, conflicts)
  VALUES (p_account, 'unsuspend', left(reason, 500), me,
          accounts_conflict_arms(me, p_account))
  RETURNING id, conflicts INTO logged, arms;

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $$;
REVOKE ALL ON FUNCTION account_unsuspend(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- moderation_bars() — the one thing the record cannot hold
-- ---------------------------------------------------------------------------
-- A refusal raises, the transaction rolls back, and any row describing it rolls
-- back with it. So somebody who has quietly made themselves party to a moderator
-- leaves no trace at all: the pattern the narrow bar is most exposed to is
-- precisely the one `account_moderation` structurally cannot record
-- (`mokawlon-2f`). Recording it anyway would mean a second connection writing
-- about an action that did not happen, which is not worth what it costs.
--
-- So it is asked live instead — which of the people I might act on would refuse
-- — and it costs nothing until somebody asks.
--
-- A FUNCTION AND NOT A VIEW, AND THE DIFFERENCE IS NOT STYLE. This has to read
-- `moderators`, which the app role has no privilege on at all, so an invoker
-- view returns zero rows for everybody and reads as an all-clear — a false
-- negative on the one question whose whole job is answering "is anybody buying
-- immunity". The fix that suggests itself is an owner-rights view with the check
-- in its WHERE. That was written, and then taken out again: it needs
-- `security_barrier`, because the planner may push a caller's own predicate
-- below that WHERE and let a leaky function see the rows it was going to remove;
-- it needs 0190's "every view is security_invoker" rule to grow its first
-- exception; it needs `schema-audit` to carry the matching list; and it leaves
-- the next owner-rights view a precedent to point at.
--
-- A `SECURITY DEFINER` function has none of that. The gate is a statement in the
-- body, so a caller's predicate applies to what came back and there is nothing
-- for it to slip underneath; the access control is a grant on a function, which
-- the standing definer audit already enumerates; and the view rule stays
-- absolute. It is the shape `app_is_moderator` already uses to answer a boolean
-- from a table the caller cannot read, returning rows instead (`mokawlon-2f`).
-- AND IT IS `plpgsql`, WHICH IS LOAD-BEARING RATHER THAN INCIDENTAL. plpgsql is
-- never inlined, so the body runs to completion — gate included — before any
-- predicate the caller added touches the result. A `LANGUAGE sql` function CAN
-- be inlined into the calling query, and then the planner is free to interleave
-- the caller's predicate with the body again, which is exactly the pushdown the
-- barrier existed to stop. Do not simplify this to sql (`mokawlon-3a`).
--
-- The cost is that it plans as a black box, so the caller's WHERE cannot reach
-- an index — nothing, for an occasional question over three moderators, and
-- worth revisiting if it ever becomes a screen with filters.
--
-- SELF-SCOPED, AND THAT IS ALSO WHY THE APP MAY CALL IT. A definer runs as the
-- owner with no RLS underneath, so its EXECUTE grant is the whole of its access
-- boundary, and what it returns is a graph of who is party to whom — which would
-- be a real disclosure if it returned the set (`mokawlon-e6`). It does not. A
-- caller gets the accounts THEY, personally, while elevated, cannot act on; and
-- every arm that puts an account there is something the caller themselves did —
-- a job they took, a review between them, a complaint or a report they filed, a
-- quote they sent. So it discloses nothing to a moderator that the moderator did
-- not already do, which is what makes the grant safe rather than merely narrow.
--
-- Unscoped it would hand every moderator the whole map — which targets each
-- OTHER moderator cannot touch, and by implication who they have worked with
-- (`mokawlon-3a`). That is the version the grant could not have carried.
--
-- WHICH WOULD HAVE COST THE ALARM, AND `bars_all_moderators` IS HOW IT SURVIVES.
-- The question this was added for is "is anybody buying immunity" — somebody who
-- bars EVERY moderator, leaving only the owner able to act. Self-scoped rows
-- cannot show that on their own: three moderators each see one unremarkable row
-- and the pattern is visible to none of them (`mokawlon-2f`).
--
-- A BOOLEAN AND NOT A COUNT, BECAUSE THE POOL IS SMALL BY NATURE. "Bars 3 of 3"
-- tells a moderator that both of the others are entangled with that account —
-- and with three moderators they know exactly who the others are, so an exact
-- count approaches naming them, which is the graph the self-scope withheld
-- (`mokawlon-3a`). Every value BELOW the threshold is pure disclosure carrying
-- no signal: "2 of 3" is not immunity, one moderator can still act, and the
-- reader is barred themselves so there is nothing for them to do with it. The
-- one value that carries the alarm is "all of them", and that is what this says.
-- The graduated version — barring many but not all — is a real thing to want and
-- belongs to the owner with the whole graph, not to a caller who can see one row
-- of it.
--
-- IT COUNTS THE BAR, NEVER THE CONFLICT FLAGS. The arms below are the ones a
-- moderator created; the flag arms are the ones a target can create for
-- themselves. Compute this from the flags and a bad actor turns their own alarm
-- on by complaining about and messaging every moderator — the alarm for
-- manufactured immunity, manufactured (`mokawlon-e6`).
--
-- A comment that cited the immunity concern over a shape that could not show it
-- would have been the worst of the three states available here, and was what
-- this nearly shipped as.
--
-- The graph itself — which moderator, through which arm — stays the owner's, and
-- there is no owner role to grant it to, because the owner is simply a moderator
-- (decision E). When W lands the platform owner they get the unscoped set: they
-- are the escape hatch when every moderator is barred, so they are the one
-- caller who needs all of it. Until then it is asked as the database owner:
--
--   SELECT a.id, count(*) FROM accounts a, moderators m
--    WHERE m.revoked_at IS NULL AND a.deleted_at IS NULL
--      AND accounts_related(m.account_id, a.id)
--    GROUP BY a.id HAVING count(*) > 1;
--
-- WHEN THAT BECOMES A CALLABLE THING, DO NOT COPY THIS ONE. Its audience is the
-- owner asking about everybody, so it inverts both decisions here: granted to
-- nobody but the owner, and NOT self-scoped. The nearest working example is
-- right here, and it is wrong for that job in exactly the two places it looks
-- most right (`mokawlon-3a`).
--
-- AND WRITE THE ZERO-MODERATOR TEST AGAINST THAT ONE. The existence clause above
-- ships here ready to be copied, but it cannot bite at this call site — the gate
-- guarantees a non-empty set — so a test for it here would pass whether or not
-- the clause existed. Over there the empty set is reachable and the test can
-- fail, which is the only place it is worth anything. Inherit the clause and its
-- exercise together, or the guard travels and the reason to trust it does not
-- (`mokawlon-3a`, `mokawlon-e6`).
CREATE FUNCTION moderation_bars()
RETURNS TABLE (account_id uuid, moderator_id uuid, bars_all_moderators boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  -- Returns nothing rather than raising. A queue asking "what would refuse me"
  -- from a session that has not elevated is a screen that should be empty, not
  -- an error — and an error would tell an unelevated caller that the question
  -- exists.
  IF NOT app_is_moderator() THEN RETURN; END IF;
  RETURN QUERY
    SELECT a.id, m.account_id,
           -- Is there any live moderator this account does NOT bar? If not,
           -- only the owner can act on them. The alarm, without the graph.
           --
           -- THE EXISTS CLAUSE IS NOT REDUNDANT, THOUGH NOTHING REACHES IT FROM
           -- HERE. "Every live moderator bars this account" is a universal, and a
           -- universal over an empty set is TRUE — so with no live moderators at
           -- all, every account would raise the immunity alarm, fired by the
           -- ABSENCE of moderators rather than by the condition (`mokawlon-e6`).
           -- That is the same shape as a test passing because the mechanism it
           -- checks is missing.
           --
           -- It cannot happen through this function: `app_is_moderator()` above
           -- requires the CALLER to hold a live `moderators` row, and the body
           -- matches on that same row, so a row only comes back when the set has
           -- at least that one member. The clause is here because the comment
           -- below tells the next author to build the owner's unscoped version
           -- out of this expression, and that one has neither this gate in front
           -- of it nor a caller who must be a moderator.
           --
           -- IT ALSO DEPENDS ON `accounts_related` NEVER RETURNING NULL, which is
           -- invisible from here. If an arm added later compared a nullable column
           -- and yielded NULL, `NOT accounts_related(...)` would go NULL, that
           -- moderator would drop out of the "does not bar" set, and this would
           -- read TRUE while somebody could still act — a false "only the owner
           -- can act". It would pass `accounts_related`'s own tests, because a
           -- NULL is merely falsy in an OR-chain. Keep every arm a proper boolean
           -- (`mokawlon-3a`).
           EXISTS (SELECT 1 FROM moderators m4 WHERE m4.revoked_at IS NULL)
             AND NOT EXISTS (SELECT 1 FROM moderators m3
                              WHERE m3.revoked_at IS NULL
                                AND NOT accounts_related(m3.account_id, a.id))
      FROM accounts a
      CROSS JOIN moderators m
     WHERE m.account_id = app_account_id()
       AND m.revoked_at IS NULL
       AND a.deleted_at IS NULL
       -- A moderator cannot be suspended at all, so "bars" says nothing here.
       AND NOT EXISTS (SELECT 1 FROM moderators m2
                        WHERE m2.account_id = a.id AND m2.revoked_at IS NULL)
       AND accounts_related(m.account_id, a.id);
END $$;
REVOKE ALL ON FUNCTION moderation_bars() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION moderation_bars() TO mokawlon_app;
