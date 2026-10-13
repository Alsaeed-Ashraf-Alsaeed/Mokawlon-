-- منصة مقاولون — a schedule the load finishes is dated by its last payment, never the load's clock.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch LB-6d, carried from LB-6c (mokawlon-2a's reviewer, R4). The plans loader replays a payment schedule
-- as its document recorded it: the milestones through `plan_save_structure`, then the acceptance, then each
-- milestone's status, written directly. `plan_totals`, an ordinary trigger on `plan_stages` (plan_id, amount,
-- status) with no `app_is_etl()` exemption, runs `plan_recount` on every status write, and the write that
-- leaves no milestone unpaid on a schedule that meets its rule finishes it. `plan_recount` stamped `now()`, the
-- load's one instant, on four rows: the schedule's `completed_at`, the hire's, the request's as it moved the
-- request from `inProgress` to `completed`, and the contractor's `contractor_jobs_done` row. E1, the hires
-- view and the request's own read serve `completedAt`, so a screen that printed it would give the migration's
-- day as when the work finished.
--
-- The time is in the document. `moveProjectStage` (backend/functions/index.js) stamps a milestone's
-- `updatedAt` in the write that moves it, so the last milestone to go paid carries the moment the schedule
-- was paid in full. Firebase left the finish to the customer («تم إنجاز المشروع» in the app, «تأكيد إنجاز
-- المشروع» on the website): the website's last payment only tells the contractor, and only the newer app build
-- also moves the request to completed and records the job, a best-effort follow-on
-- (`_maybeRecordCompletedJob`, project_plan_cubit.dart). A document the load finishes is one whose customer had
-- not confirmed it, and the load finishes it as this backend does live, at the last payment, without asking
-- (the session's decision, the owner's to overturn: YOUR-STEPS, 12 October).
--
-- So `plan_recount` reads the moment from the milestones when the load replays them: the latest `updated_at`
-- among the paid ones, which the loader writes from each milestone's `updatedAt`, else its stand-in,
-- 1 January 2000, Riyadh. Live, it is `now()`, as before. Every other line is 0306's, character for
-- character.
--
-- Measured with a probe of three fabricated schedules through the real loader, against this database without
-- and with this migration (scratchpad lb6d/probe-r4.mjs). Before → after:
--   paid in full and accepted, the payments dated 5 January and 5 February 2026:
--     the schedule's, the hire's, the request's and the job's completion   the load's clock → 2026-02-05 10:00
--   paid in full and accepted, no payment readably dated                   the load's clock → 2000-01-01 00:00
--   the control, never accepted and paid below the hire's price            unfinished → unfinished
-- L3, which compares a request's status with its document, refused the load on both finished requests; its
-- half of the change is the loader's.
--
-- Every database today is built from empty, so the replacement meets no rows.

CREATE OR REPLACE FUNCTION plan_recount(plan_ uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total numeric; paid numeric; n_open int;
        done boolean; accepted boolean; floor_ numeric; finished timestamptz;
BEGIN
  SELECT coalesce(sum(amount), 0),
         coalesce(sum(amount) FILTER (WHERE status = 'paid'), 0),
         count(*) FILTER (WHERE status <> 'paid')
    INTO total, paid, n_open
    FROM plan_stages WHERE plan_id = plan_;

  -- A SCHEDULE FINISHES A JOB ONLY IF IT IS ONE THE CONTRACTOR AGREED TO, and
  -- «every milestone paid» alone was not that. It was a second completion door
  -- that skipped the first one's guard: a customer who had paid 100,000 of
  -- 300,000 deleted the two unpaid milestones — allowed, neither had started —
  -- and the plan completed itself, crediting the contractor and closing the job
  -- 200,000 short while `request_complete` refused the same thing (`mokawlon-e6`,
  -- HIGH). A redraft clears the contractor's acceptance, so asking for it here
  -- is what makes a shrunk schedule wait for them.
  --
  -- OR it pays at least the figure they last agreed to: the total they accepted,
  -- or the hire's price where they never accepted one. That is
  -- the exit the same reviewer asked for: without it, a contractor who stops
  -- answering after being paid in full leaves the customer a project that can
  -- never finish, which is YOUR-STEPS S with a new way in before S has a way
  -- out. A shrink cannot reach this branch, because a shrunk schedule totals
  -- less than the last accepted one and a paid milestone's amount is frozen.
  --
  -- The last acceptance, not the larger of the two, which was the first
  -- version: that stranded a customer who had paid every riyal of a schedule
  -- agreed below the quote — 250,000 accepted on a 300,000 hire — until the
  -- contractor came back (`mokawlon-e6`). A deal renegotiated down is normal,
  -- and `accepted_total` is written only by the contractor's own acceptance,
  -- so it cannot be lowered without them.
  --
  -- THE FLOOR HAS TO BE ABOVE ZERO, and the first version of this rule, which
  -- used the hire's price alone, missed that before it landed. A quote priced
  -- «after the site visit» is filed at 0 and hired at `agreed_price` 0, so
  -- «pays at least what the hire agreed» was true from the first riyal and the
  -- shrink came straight back for every unpriced hire — a normal path here, and
  -- the one where the plan is the only record of the money (`mokawlon-e6`).
  -- The accepted total is what closes it THROUGH THE DOORS: a milestone cannot
  -- start without an acceptance, so any plan whose money moved through a door
  -- carries one. That bound is the whole of it, and an earlier version of this
  -- comment did not have it — "any plan with money paid carries one" is false off
  -- the doors. `app_is_etl()` exempts the stage matrix, and `plan_totals` is an
  -- ORDINARY trigger, so it fires outside replica: an ETL-role write in NORMAL
  -- mode can mark an unpriced, never-accepted plan fully paid and `plan_recount`
  -- runs on it.
  --
  -- SO THE TWO FRAGMENTS ARE NOT EQUALS. This comment used to say "removing
  -- either alone leaves the unpriced test green, because the other still holds —
  -- so drop neither", which is true of that test and invites the wrong reason.
  -- Measured in three trees, state BUILT rather than reasoned about, controls in
  -- both arms:
  --
  --     drop the accepted total   caught — "a deal agreed below the quote
  --                               finishes when its schedule is paid" reds
  --     remove `> 0`              red NOTHING anywhere before ad06c33; the test
  --                               named below is the only thing that reds for it
  --     with `> 0` gone           an unpriced, never-accepted plan holding a paid
  --                               stage COMPLETES ITSELF — completed_at NULL with
  --                               the fragment, SET without it, and the control
  --                               reads total/paid recomputed OFF THE STAGES in
  --                               BOTH arms, so plan_recount really ran
  --
  -- `mokawlon-e6` found this, then reversed their own first reading of it twice —
  -- "unreachable", then "the test would pass by absence" — and was corrected both
  -- times by building the state and watching the recount run rather than by
  -- reading further. Reproduced by `mokawlon-2f` and here. That is the lesson
  -- this file keeps teaching: everything else here can be re-derived from the
  -- source, and reachability cannot.
  --
  -- So `> 0` is neither defence-in-depth against something unreachable nor inert:
  -- it is a live guard on a reachable state. Until ad06c33 nothing in the suite
  -- exercised it, which is why removing it came back green. It is covered now, by
  -- `0060_plans.test.mjs`, "and the ETL role can pay an unpriced, never-accepted
  -- plan to zero without finishing it" (`mokawlon-e6`). Measured against the whole
  -- suite at that commit: baseline 1077/1077, and with `> 0` removed exactly ONE
  -- leaf reds — that test and nothing else — with a catalogue control confirming
  -- the fragment had actually gone.
  --
  -- The red lands on the GUARD assertion, not on one of the test's four
  -- preconditions (`mokawlon-2f`, who read which one fired). That distinction is
  -- the point rather than a detail: a precondition firing would mean a fixture
  -- that never reached the state, which counts identically to a caught guard and
  -- means the opposite of it. The test also asserts the recount RAN before it
  -- asserts the plan did not finish, so it cannot pass by the state never having
  -- been built. If you are removing `> 0`, that test is what should stop you.
  --
  -- What the rule means, re-derived rather than re-run (`mokawlon-e6`): a
  -- pending milestone cannot start without a current acceptance, a paid one is
  -- frozen, and a started one cannot be removed — so «every milestone paid, no
  -- current acceptance, and a total at least the last accepted one» can only
  -- describe a contractor paid what they last agreed to.
  SELECT p.accepted_by_contractor_at IS NOT NULL,
         coalesce(p.accepted_total,
                  (SELECT e.agreed_price FROM engagements e WHERE e.id = p.engagement_id), 0)
    INTO accepted, floor_
    FROM project_plans p WHERE p.request_id = plan_;
  done := n_open = 0 AND total > 0 AND (accepted OR (floor_ > 0 AND total >= floor_));

  -- WHEN IT FINISHED (0329). Live, the moment it does — the payment, the acceptance or the redraft that
  -- finishes it — which is now. The load replays a schedule its document already recorded, so there it
  -- is the last payment the document dates: the latest milestone `updated_at`, which the loader writes
  -- from each one's `updatedAt` in the statement that marks it paid, and its stand-in, 1 January 2000,
  -- Riyadh, for one with none readable. `now()` there was the load's one instant: the migration's day as
  -- when the work finished, on the schedule, the hire, the request and the contractor's completed job
  -- (mokawlon-2a's reviewer, LB-6c R4). Used only when `done`, when there is a milestone and every one
  -- of them is paid.
  finished := CASE WHEN app_is_etl()
                   THEN (SELECT max(s.updated_at) FROM plan_stages s WHERE s.plan_id = plan_)
                   ELSE now() END;

  UPDATE project_plans
     SET total_amount = total, paid_amount = paid,
         completed_at = CASE WHEN done THEN coalesce(completed_at, finished) END
   WHERE request_id = plan_;

  -- A finished schedule finishes the work, on the request and on the hire.
  IF done THEN
    UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, finished)
     WHERE id = plan_ AND status = 'inProgress';
    -- FROM THE ENGAGEMENT, THE WAY `request_complete` DOES IT. The previous
    -- version of this joined on `(request_id, contractor_id)` and said that
    -- «cannot be detached». `mokawlon-2f` showed that was false for exactly the
    -- case it was written for. After a wrong-contractor correction the plan
    -- still said X while the engagement said Y, the pair matched nothing, and
    -- the hire stayed open. The older link join worked there; mine did not.
    --
    -- The two doors that finish a job — this one and the customer's
    -- `request_complete` — must not disagree about who finished it.
    -- `request_complete` reads the contractor and the engagement from
    -- `engagements`, so this does too. The composite foreign key above keeps
    -- the plan's own contractor from drifting away from it.
    UPDATE engagements e SET completed_at = coalesce(e.completed_at, finished)
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL;
    INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
    -- `job_key`, not a key of this door's own: the customer's «تم إنجاز
    -- المشروع» button finishes the same project, and two keys would count it
    -- twice on the contractor's public completed count.
    -- Credited to the ENGAGEMENT's contractor and id, not the plan's: the
    -- plan-side version wrote a row naming account X with engagement E2, which
    -- belongs to Y — a record that contradicted itself.
    SELECT e.contractor_id, job_key(e.request_id),
           left(coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                          WHERE rt.request_id = e.request_id ORDER BY rt.ordinal LIMIT 1), 'مشروع'), 200),
           finished, e.id
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL
       AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
    ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
  END IF;
END $$;
-- Internal, as 0060 left it: a definer that writes four tables, called by other definers only.
REVOKE ALL ON FUNCTION plan_recount(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
