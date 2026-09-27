-- منصة مقاولون — the description has no other door (the H5-0a fixes, rev).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0305 made a project's description, its search words and its free-text answers a contractor's and
-- the project's own customer's to read — and gated them in `request_board`. The gate binds readers of
-- the view. Rev's whole-set sweep found the doors around it, and each is closed here or in core:
--
--   * THE ADDRESS (F1, HIGH). D3 minted the slug from the brief's opening words, so the sitemap
--     handed a crawler the text the page withholds. Fixed in core (`createRequest` mints from the
--     first trade's label and the city, as the ETL does); nothing in the database changes.
--   * A QUOTE BY A NON-CONTRACTOR (F2, MEDIUM). D13 asked only for a sign-in, and D19 then read the
--     quote's author the description from the base table. Core now refuses by name and D19 asks the
--     gate; `trg_applications_gate` below refuses the insert too, after its ETL bypass — Firebase
--     never asked, so the load may carry such an offer and must not be refused for it.
--   * THE FREE TEXT BY KIND (F3, LOW). `request_specs_without_text` dropped the keys declared `text`
--     — a denylist of kinds: a new free-text kind would have passed through. It now keeps only the
--     kinds known to be bounded, so a kind nobody has judged fails CLOSED.
--   * THE JOB TITLE (latent, rev). `request_complete` and `plan_recount` default a completed job's
--     title to the brief's first 200 characters, and `contractor_jobs_done`'s read policy is `true`.
--     No route publishes titles today; the first that did would publish the descriptions. The
--     default is now the project's first trade — what its address says — or «مشروع».
--
-- 0305's header says the description is in the view "three times" and that "not to search engines"
-- follows from the gate "and needs no second mechanism". Both were false while the address carried
-- the words; the migration is applied and its text is sha-pinned, so the correction is here and in
-- `backend/db/README.md`.
--
-- Each replace below is the function's latest text with only the named lines changed. A replace
-- fires the event trigger, which takes EXECUTE from PUBLIC and the reporting login, and from the app
-- and the worker on a definer — so every grant the function holds today is restated after it.

-- Up Migration

CREATE OR REPLACE FUNCTION trg_applications_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE parent requests%ROWTYPE;
BEGIN
  SELECT * INTO parent FROM requests WHERE id = NEW.request_id FOR SHARE;
  -- NOT FOUND IS A REFUSAL, never a pass.
  --
  -- Every test below reads a field of `parent`, and a field of an empty record
  -- is NULL: `parent.status <> 'open'` is NULL, an IF on NULL does not fire, and
  -- the guard waves the row through. SECURITY DEFINER above fixes the case where
  -- the row exists and the CALLER cannot see it; this fixes the case where it is
  -- genuinely gone. Both are "the row I needed is not there", and only one of
  -- them is about visibility.
  --
  -- `complaint_evidence_guard` is the one function in this schema that got this
  -- right from the start — `IF want IS NULL OR position(...) <> 1` puts
  -- not-found in the same condition as the mismatch. (`mokawlon-90`, whose
  -- refinement this is: they proposed the definer fix and then found the better
  -- rule underneath it.)
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that project does not exist' USING ERRCODE = '23503';
  END IF;
  IF parent.customer_id = NEW.contractor_id THEN
    RAISE EXCEPTION 'a contractor cannot quote on their own project' USING ERRCODE = '23514';
  END IF;
  IF app_is_etl() THEN RETURN NEW; END IF;
  -- A QUOTE IS A CONTRACTOR'S (rev, H5-0a F2) — after the ETL's return, because Firebase never
  -- asked (`isOwner(contractorPhone)` only) and the load may carry such an offer. Nothing asked it
  -- here either, and «عروضي» then read the quote's author the project's description, the text
  -- 0305 gives a contractor and the project's own customer only. D13 asks first, by name.
  IF NOT EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = NEW.contractor_id) THEN
    RAISE EXCEPTION 'a quote is a contractor''s' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'a quote is filed pending' USING ERRCODE = '23514';
  END IF;
  IF parent.status <> 'open' OR parent.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
-- A trigger function: EXECUTE is never checked when it fires, and it held nothing but the owner's.
REVOKE ALL ON FUNCTION trg_applications_gate() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION request_specs_without_text(p_specs jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
    FROM jsonb_each(CASE WHEN jsonb_typeof(p_specs) = 'object' THEN p_specs ELSE '{}'::jsonb END) e
   WHERE EXISTS (SELECT 1 FROM spec_fields f WHERE f.catalogue = 'project' AND f.key = e.key)
     -- AN ALLOWLIST OF KINDS (rev, F3): every declaration of the key must be a kind whose values
     -- the catalogue bounds. A kind nobody has judged — the next one added to spec_fields — is
     -- withheld until somebody adds it here, rather than published until somebody notices.
     AND NOT EXISTS (SELECT 1 FROM spec_fields f
                      WHERE f.catalogue = 'project' AND f.key = e.key
                        AND f.kind NOT IN ('integer', 'decimal', 'boolean', 'choice', 'multiChoice'))
$$;
GRANT EXECUTE ON FUNCTION request_specs_without_text(jsonb) TO mokawlon_ro;

CREATE OR REPLACE FUNCTION request_complete(p_id uuid, p_title text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked whether a project exists. It said 42501 here and
    -- 23503 above, which told a stranger the difference between an id that is somebody
    -- else's and an id that is nobody's — the oracle every other door in this family
    -- collapses. Same code, same words, same `CONSTRAINT`.
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status <> 'inProgress' THEN
    RAISE EXCEPTION 'only a project in progress finishes'
      USING ERRCODE = '23514', CONSTRAINT = 'request_in_progress';
  END IF;
  -- A PLAN IS THE COMPLETION DOOR WHEN THERE IS ONE. This button is for the
  -- hire that never had a payment schedule; `plan_recount` finishes the one
  -- that did, when its last milestone is paid. They disagreed, and this door
  -- won. Measured with three milestones, one paid (100,000 of 300,000):
  --
  --     request_complete  -> accepted
  --     request completed, engagement completed, one jobs-done credit
  --     plan paid 100000 of 300000, completed_at NULL
  --     the contractor then starts milestone 2 on the «completed» project -> accepted
  --
  -- The hire and the contractor's public count said finished while the plan
  -- said 200,000 was still owed, and the customer had closed out the job — and
  -- opened the review — before paying the rest. It refuses on a milestone that
  -- is not `paid`, not on the existence of a plan, so an empty plan header does
  -- not strand a lump-sum hire. One tap away from the commit that granted this
  -- function to the app, which is this one. (`mokawlon-e6`.)
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_id AND s.status <> 'paid') THEN
    RAISE EXCEPTION 'this project has a payment plan with milestones still to pay; it finishes when the last one is paid'
      USING ERRCODE = '23514', CONSTRAINT = 'request_plan_unpaid';
  END IF;
  -- AND A PLAN THAT HAS NOT FINISHED IS NOT FINISHED BY THIS BUTTON. The check
  -- above asks only whether a milestone is unpaid, and after a shrink none is.
  -- A customer who had paid 100,000 of 300,000 deleted the rest; the plan
  -- rightly refused to complete on that, because the contractor had not agreed
  -- to the smaller schedule; and then «تم إنجاز المشروع» completed the request,
  -- the hire and the credit anyway, 200,000 short (`mokawlon-2f`, HIGH). Two
  -- copies of «may this job finish», disagreeing. So once a plan has
  -- milestones the plan is the completion path: a plan that met its rule has
  -- already completed the request, and this door then answers «only a project
  -- in progress finishes». An empty header still lets a lump-sum hire finish.
  IF EXISTS (SELECT 1 FROM project_plans p
              WHERE p.request_id = p_id AND p.completed_at IS NULL
                AND EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p.request_id)) THEN
    RAISE EXCEPTION 'this project''s payment plan has not finished: the contractor has not accepted the schedule as it now stands'
      USING ERRCODE = '23514', CONSTRAINT = 'request_plan_unaccepted';
  END IF;

  UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
   WHERE id = p_id;
  UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
  INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
  SELECT e.contractor_id, job_key(p_id),
         left(coalesce(nullif(btrim(coalesce(p_title, '')), ''),
                       coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                          WHERE rt.request_id = p_id ORDER BY rt.ordinal LIMIT 1), 'مشروع')), 200),
         now(), e.id
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
  ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
END $$;
-- As it held before this replace: the app, and nobody else.
GRANT EXECUTE ON FUNCTION request_complete(uuid, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION plan_recount(plan_ uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total numeric; paid numeric; n_open int;
        done boolean; accepted boolean; floor_ numeric;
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

  UPDATE project_plans
     SET total_amount = total, paid_amount = paid,
         completed_at = CASE WHEN done THEN coalesce(completed_at, now()) END
   WHERE request_id = plan_;

  -- A finished schedule finishes the work, on the request and on the hire.
  IF done THEN
    UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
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
    UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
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
           now(), e.id
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL
       AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
    ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
  END IF;
END $$;
-- Internal, as 0060 left it: a definer that writes four tables, called by other definers only.
REVOKE ALL ON FUNCTION plan_recount(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
