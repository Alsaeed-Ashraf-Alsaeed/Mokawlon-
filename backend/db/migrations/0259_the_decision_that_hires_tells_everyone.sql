-- منصة مقاولون — the decision that hires, and everyone it reaches.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- D16. `application_decide` has existed since 0040 and is reached for the first time by a
-- route in this batch. It is the first write in this migration whose blast radius is OTHER
-- PEOPLE'S ROWS: one customer's tap rejects every rival's quote, takes the project off the
-- board, creates the engagement and both party rows, and — from here — tells the winner they
-- won and every loser they lost, in Firebase's own words, and opens the thread the winner is
-- told they can now use.
--
-- WHAT WAS ALREADY THERE (0050, `trg_application_approval`, AFTER UPDATE OF status): the
-- rivals' rejection, the request's move to `inProgress`, the engagement (revived on a re-hire
-- by `ON CONFLICT (request_id, contractor_id)` — the full unique constraint is the ARBITER of
-- that upsert, and a partial one would break it, which is why it is not partial), the two
-- party rows, and the plan following the hire. None of that moves here; it is restated below
-- only so its two refusals carry NAMES.
--
-- WHAT WAS MISSING: nobody was told. In Firebase the winner got «تم قبول عرضك» and the losers
-- «لم يتم قبول عرضك» from the app, after the batch, best-effort — the cubit's own comment says
-- "for the first time in this app's life the losers are told they lost". Here both are inside
-- the decision's transaction, so a decision that rolls back tells nobody and a decision that
-- commits tells everyone, and there is no third state.
--
-- THE FAN-OUT IS TRANSACTIONAL BY MECHANISM, NOT BY CARE (`mokawlon-a0`): a notification row
-- reaches the outside world only through `trg_notifications_emit`, which does an outbox INSERT
-- and a `pg_notify` — the first is a row, the second is delivered only on COMMIT. No dblink,
-- http or autonomous transaction exists in this schema. So statement order does not decide
-- whether a losing decision leaks a notice; the transaction does. The engagement is still
-- written FIRST (by the trigger, on the status UPDATE, before any notice below), because
-- `engagements_one_live` is the arbiter of who hired and a loser should do no other work — a
-- lock-order argument, not a test-design one.
--
-- WHO IS TOLD, read from the ROWS rather than from a list the door carries: the rivals this
-- decision rejected are exactly the `applications` rows whose `decided_at` is this
-- transaction's `now()` — a rival rejected earlier keeps its earlier stamp and is not told
-- again (the trigger's `WHERE status = 'pending'` is what keeps that stamp). The winner is one
-- row. So "everyone told" and "everyone rejected" are the same set by construction, and the
-- test reads each from a different place to prove it.
--
-- THE THREAD opens for the winner unless the pair is blocked. A block does not refuse the
-- hire — the customer chose this contractor knowing who they are — it only withholds the
-- thread, which the send would refuse anyway. A DEFAULT, recorded here rather than decided:
-- Firebase never opened a thread on approval at all (the winner's notice says «يمكنك الآن
-- التواصل معه مباشرة», you can now contact them directly), so this is the plan's addition, and
-- the block case is the corner it did not cover.
--
-- THE ORACLE, closed as 0256 and 0257 closed it: "not yours" and "no such quote" were 42501
-- and 23503 — a caller could walk uuids. Both are 23503 `quote_is_yours` now. The other
-- refusals are NAMED so core answers them instead of a 500: `decision_required`,
-- `quote_move`, `request_already_hired`, `project_open`. `application_decide` answers the
-- ETL path nothing (no notices, no thread): those people were told by Firebase at the time.

-- Up Migration

CREATE OR REPLACE FUNCTION application_decide(p_application uuid, p_status application_status)
RETURNS application_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE;
  decider_name text; opened uuid;
BEGIN
  IF p_application IS NULL OR p_status IS NULL THEN
    RAISE EXCEPTION 'a decision needs a quote and a status'
      USING ERRCODE = '22023', CONSTRAINT = 'decision_required';
  END IF;
  -- THE PROJECT IS LOCKED FIRST, THEN THE QUOTE — the one lock order (0223), and here it
  -- is what makes two customers' taps serialise instead of deadlock. 0040 locked the quote
  -- first: two approvals of two quotes on one project each held its own quote's row and
  -- waited for the other's, because the winner's trigger rejects every rival IN THE SAME
  -- STATEMENT and needs their rows. MEASURED, and the measurement needed lining up: two
  -- taps fired together never collided in three runs — the window is a few microseconds —
  -- so the test holds the request row from a third connection until both decisions have
  -- taken their first lock, then lets go. Under 0040's order that is a deadlock, 40P01, a
  -- 500 to a customer who did nothing wrong; under this order the second reads a quote the
  -- first has already rejected and is told «this project already has a hired contractor».
  -- Reading the quote unlocked to learn its project, then locking the project, then locking
  -- the quote means every decision on one project queues behind the request row, holding
  -- nothing while it waits.
  SELECT * INTO a FROM applications WHERE id = p_application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  -- ONE ANSWER for "not yours" and "not there" (0256), so this cannot be walked for ids.
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  -- HIRING NEEDS A PROJECT THAT CAN HIRE (`mokawlon-2f`, `mokawlon-e6` — see 0040/0050 for
  -- the two live bugs these guards closed). Rejecting stays allowed on a closed or deleted
  -- project, because a rejection creates nothing.
  --
  -- ASKED BEFORE THE MOVE CHECK, deliberately: the customer whose second tap lost the race
  -- above is told «this project already has a hired contractor», which is what happened —
  -- not «a quote cannot move from rejected to approved», which is how it happened.
  IF p_status = 'approved' THEN
    IF EXISTS (SELECT 1 FROM applications o
                WHERE o.request_id = a.request_id AND o.status = 'approved' AND o.id <> a.id) THEN
      RAISE EXCEPTION 'this project already has a hired contractor; un-hire them before hiring another'
        USING ERRCODE = '23505', CONSTRAINT = 'request_already_hired';
    END IF;
    IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'only an open project can hire'
        USING ERRCODE = '23514', CONSTRAINT = 'project_open';
    END IF;
  END IF;
  -- The four moves a customer makes. Withdrawing is the contractor's, and nothing moves a
  -- withdrawn quote.
  IF NOT ((a.status = 'pending'  AND p_status IN ('approved', 'rejected'))
       OR (a.status = 'approved' AND p_status = 'pending')
       OR (a.status = 'rejected' AND p_status = 'pending')) THEN
    RAISE EXCEPTION 'a quote cannot move from % to %', a.status, p_status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_move';
  END IF;

  -- THE DECISION. `trg_application_approval` fires on this statement and does the rest of
  -- the hire — rivals, request, engagement, parties, plan — before control returns here.
  UPDATE applications
     SET status = p_status,
         decided_at = CASE WHEN p_status IN ('approved', 'rejected') THEN now() END
   WHERE id = p_application;

  -- THE NEWS. Not on the ETL path: those decisions happened months ago and Firebase told
  -- those people then. Everything below is one transaction with the UPDATE above.
  IF app_is_etl() THEN RETURN p_status; END IF;
  -- Firebase's `_name()`: the customer's name, or «أحد المستخدمين» when there is none.
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO decider_name
    FROM accounts WHERE id = r.customer_id;

  IF p_status = 'approved' THEN
    -- The winner: `NotificationEvents.applicationApproved`, verbatim.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'تم قبول عرضك',
            decider_name || ' قبل عرضك، يمكنك الآن التواصل معه مباشرة',
            'request', r.id, r.customer_id, false);
    -- The losers: everyone THIS decision rejected. `decided_at = now()` is this transaction's
    -- stamp; a rival rejected in an earlier decision keeps an earlier one and is not told
    -- twice. `NotificationEvents.applicationRejected`, verbatim.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT o.contractor_id, 'applicationUpdate', 'لم يتم قبول عرضك',
           'اعتذر ' || decider_name || ' عن عرضك على هذا الطلب',
           'request', r.id, r.customer_id, false
      FROM applications o
     WHERE o.request_id = r.id AND o.id <> a.id
       AND o.status = 'rejected' AND o.decided_at = now();
    -- The thread the winner was just told they can use. Withheld, not refused, for a blocked
    -- pair (see the header). `conversation_open` derives its caller, which is the customer
    -- here; returns the existing thread if the two already have one.
    IF app_account_id() IS NOT NULL AND NOT blocked_between(r.customer_id, a.contractor_id) THEN
      opened := conversation_open(a.contractor_id, left(r.details, 200), r.id);
    END IF;
  ELSIF p_status = 'rejected' THEN
    -- One quote turned down on its own: the same words the losers get.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'لم يتم قبول عرضك',
            'اعتذر ' || decider_name || ' عن عرضك على هذا الطلب',
            'request', r.id, r.customer_id, false);
  END IF;
  -- Back to `pending` tells nobody: it is the customer changing their mind before anyone is
  -- owed an answer, and the un-hire's own consequences are the trigger's.
  RETURN p_status;
END $$;

-- Restated: a definer can come back from a replace without its grants (batch 5e), and since
-- 0258 the event trigger takes the worker's too. 0040 granted the app alone; kept so.
REVOKE ALL ON FUNCTION application_decide(uuid, application_status) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------
-- THE TRIGGER, RESTATED ONLY TO NAME ITS TWO REFUSALS. 0050's body, generated from the
-- installed function with each substitution asserted to occur exactly once; nothing else
-- in it changes. A trigger function has no callers to grant, so nothing is restated below it.
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trg_application_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE req requests%ROWTYPE; eng uuid;
BEGIN
  SELECT * INTO req FROM requests WHERE id = NEW.request_id FOR UPDATE;

  IF NEW.status = 'approved' THEN
    -- Every rival loses, in the same breath. When this was three separate
    -- writes the app shipped every combination of them landing without the
    -- others (`users_firestore.dart:1198`).
    UPDATE applications
       -- `now()` HERE IS TRUE OF TODAY'S DATA, NOT OF THE SCHEMA, which is why
       -- it is written down. `mokawlon-90` swept all forty trigger functions
       -- for `now()` writers on the ETL path: five are guarded by
       -- `app_is_etl()`, one was the verification badge and was wrong, and this
       -- is one of the two that are correct for a reason rather than by a rule.
       --
       -- It cannot fire during the migration: the export holds 13 application
       -- records, ALL `pending`, none approved — and the source has no
       -- `decidedAt` field at all, so there is no original date to overwrite if
       -- it did. Both halves are properties of THIS EXPORT. If a later export
       -- carries an approved application, the rivals it rejects will be dated
       -- migration day, and this paragraph is where that is decided.
       SET status = 'rejected', decided_at = now()
     WHERE request_id = NEW.request_id AND id <> NEW.id AND status = 'pending';

    UPDATE requests SET status = 'inProgress' WHERE id = req.id AND status = 'open';

    INSERT INTO engagements (request_id, application_id, customer_id, contractor_id,
                             hired_at, agreed_price, agreed_duration_days)
    VALUES (req.id, NEW.id, req.customer_id, NEW.contractor_id,
            coalesce(NEW.decided_at, now()), NEW.price, NEW.duration_days)
    ON CONFLICT (request_id, contractor_id) DO UPDATE
       SET application_id = EXCLUDED.application_id,
           -- A RE-HIRE IS A HIRE, on the deal approved this time. The row is
           -- reused, and it kept the first hire's price, duration and moment
           -- through an un-hire, a renegotiated quote and a re-hire, while the
           -- customer had knowingly hired at the new terms (`mokawlon-2f`).
           -- Whatever reads the agreed figure — a plan seeded from it, a
           -- commission, a dispute — read the stale one. The view counter's
           -- shape again: a derivation written once from a source that moves.
           hired_at = EXCLUDED.hired_at, agreed_price = EXCLUDED.agreed_price,
           agreed_duration_days = EXCLUDED.agreed_duration_days,
           cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL
    RETURNING id INTO eng;

    -- AND THE SCHEDULE FOLLOWS THE HIRE. An un-hire that was allowed — every
    -- milestone still pending — left the plan naming the contractor who had
    -- gone: the new one could not act on it, the customer could not re-point it
    -- or open another, and deleting it was the only way out (`mokawlon-2f`).
    -- Both columns move together, because the composite foreign key demands it,
    -- and the acceptance and the figure it recorded go with them: the new
    -- contractor has agreed to nothing yet. Only while nothing has started,
    -- which is the same condition that let the un-hire happen at all.
    UPDATE project_plans p
       SET contractor_id = NEW.contractor_id, engagement_id = eng,
           accepted_by_contractor_at = NULL, accepted_total = NULL
     WHERE p.request_id = NEW.request_id
       AND NOT EXISTS (SELECT 1 FROM plan_stages st
                        WHERE st.plan_id = p.request_id
                          AND st.status IS DISTINCT FROM 'pending');

  ELSIF OLD.status = 'approved' THEN
    -- A FINISHED HIRE IS NOT UN-HIRED. The engagement's own CHECK refused it
    -- already — completed and cancelled cannot both be set — but as «violates
    -- check constraint "engagements_check1"», which is what reached the
    -- customer (`mokawlon-e6`). Said in words, and before the plan guard below,
    -- which would answer a fully paid plan with a sentence about work starting.
    IF EXISTS (SELECT 1 FROM engagements e
                WHERE e.request_id = NEW.request_id AND e.contractor_id = NEW.contractor_id
                  AND e.cancelled_at IS NULL AND e.completed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'this hire is finished, and a finished project is not un-hired'
        USING ERRCODE = '23514', CONSTRAINT = 'engagement_finished';
    END IF;
    -- NOT ONCE WORK HAS STARTED. Un-hiring a contractor who has moved a
    -- milestone is a dispute, and money may already have moved on it.
    -- `mokawlon-e6` showed what the unguarded button did: the un-hired
    -- contractor kept the plan, the next hire inherited it, and the job credit
    -- went to whoever the recount believed rather than whoever did the work.
    --
    -- A DEFAULT, not a settled rule — YOUR-STEPS item J. The alternative is to
    -- allow it and reset the plan for the next contractor, keeping paid
    -- milestones recorded against the one who was paid. Refusing was chosen
    -- because it is reversible, and because it keeps every state in which the
    -- two ways of finishing a job could disagree unreachable.
    IF EXISTS (SELECT 1 FROM project_plans p JOIN plan_stages st ON st.plan_id = p.request_id
                WHERE p.request_id = NEW.request_id AND p.contractor_id = NEW.contractor_id
                  AND st.status IS DISTINCT FROM 'pending') THEN
      RAISE EXCEPTION 'this contractor has started work on the payment plan; un-hiring them '
        'is a dispute to resolve, not a status change'
        USING ERRCODE = '23514', CONSTRAINT = 'plan_started';
    END IF;
    -- Cancelled, not deleted: a review written against this engagement still
    -- has to resolve, and the composite foreign key would take it with the row.
    UPDATE engagements
       -- WHO DID IT, not who owns the request. This hardcoded the customer, so
       -- when a contractor un-approved their own quote the record said the
       -- customer had cancelled (2f, 90). The status lock now stops that route,
       -- and this makes the record true for any caller that remains: the
       -- deciding customer through `application_decide`, the moderator, or — with
       -- no session, on the owner or ETL path — the customer, as before.
       SET cancelled_at = now(), cancelled_by = coalesce(app_account_id(), req.customer_id),
           cancel_reason = 'the quote was un-approved'
     WHERE request_id = NEW.request_id AND contractor_id = NEW.contractor_id
       AND cancelled_at IS NULL;
    UPDATE requests SET status = 'open'
     WHERE id = req.id AND status = 'inProgress'
       AND NOT EXISTS (SELECT 1 FROM applications a
                        WHERE a.request_id = req.id AND a.status = 'approved');
  END IF;
  RETURN NULL;
END $$
;
