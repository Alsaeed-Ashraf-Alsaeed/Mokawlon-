-- منصة مقاولون — a loaded hire leaves its rivals as the source left them, and a time the loader stood in
-- is not a reply.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch LB-3b, from rev's audit of it.
--
-- 1. THE RIVALS OF A LOADED HIRE. `trg_application_approval` rejects every rival still pending, at
--    `now()`, when a quote is approved. The loader presents each quote's own transition, in file order,
--    so the outcome depended on which file came first, and one order refused the commit (L10: a
--    rival's `decided_at` at the load's clock against a source with no decision). Under the ETL the
--    trigger now leaves the rivals alone; each loads with its own source status. 0259's paragraph had
--    named this as the place the decision would be made.
--
-- 2. THE REPLY CLOCK. `trg_applications_count` adds each quote's minutes since its project was published
--    to the contractor's `quote_response_minutes`, and `avg_response_minutes` is on every contractor card
--    from three replies up, printed «خلال ساعة» below ninety minutes. `greatest(0, …)` scored a quote filed
--    before its project's publication as an INSTANT reply. LB-3b files an undated quote at the stand-in,
--    1 January 2000, so every undated quote became one (rev measured a card going from «خلال 2 ساعات» to
--    «خلال ساعة»); and a dated quote on an undated project, published at the same stand-in, added about
--    twenty-six years. A reply is now an interval the product can produce: a published project, a quote
--    filed at or after the publication, and neither end at the stand-in. Anything else is not counted at
--    all, in the count or in the minutes. Verifier G recounts both by the same rule.
--
-- The stand-in instant is written here as a literal, `2000-01-01 00:00:00+03`. It is the ETL's
-- UNDATED_PHOTO_AT, and 0324's test holds the two equal. No row the product writes carries it.

CREATE OR REPLACE FUNCTION trg_applications_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE published timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE requests SET applications_count = applications_count + 1
     WHERE id = NEW.request_id RETURNING published_at INTO published;
    -- A REPLY IS AN INTERVAL THE PRODUCT CAN PRODUCE (0324). A quote filed before its project was
    -- published, or with the loader's stand-in at either end, says nothing about how fast anyone
    -- answered, and `greatest(0, …)` counted it as an instant answer.
    IF published IS NOT NULL AND NEW.filed_at >= published
       AND published <> timestamptz '2000-01-01 00:00:00+03'
       AND NEW.filed_at <> timestamptz '2000-01-01 00:00:00+03' THEN
      UPDATE contractor_profiles
         SET quote_responses = quote_responses + 1,
             quote_response_minutes = quote_response_minutes
               + extract(epoch FROM NEW.filed_at - published) / 60
       WHERE account_id = NEW.contractor_id;
    END IF;
    RETURN NULL;
  END IF;
  UPDATE requests SET applications_count = greatest(0, applications_count - 1)
   WHERE id = OLD.request_id;
  RETURN NULL;
END $$;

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
    --
    -- NOT UNDER THE ETL (0324; rev, LB-3b). The paragraph this replaces said the rivals a loaded hire
    -- rejects would be dated migration day "if a later export carries an approved application", and
    -- that it was where the decision would be made. It is made here: the loader applies each quote's
    -- own status, in file order, which is by the contractor's phone and has nothing to do with who was
    -- hired. A rival still pending in the source, listed before the hire, loaded `rejected` at the
    -- load's clock and L10 refused the commit; listed after, it loaded `pending` beside the hire. Left
    -- alone, every quote loads with the status Firebase showed, in either order, and a pending rival is
    -- inert: `application_decide` refuses a second hire, and any hire on a project that is not open.
    IF NOT app_is_etl() THEN
      UPDATE applications
         SET status = 'rejected', decided_at = now()
       WHERE request_id = NEW.request_id AND id <> NEW.id AND status = 'pending';
    END IF;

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
END $$;
