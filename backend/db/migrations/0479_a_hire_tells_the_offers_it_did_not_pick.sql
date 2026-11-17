-- منصة مقاولون — 0479: a hire tells every other offer it was not picked, and tells the picked one where to talk.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 17 Nov 2026, first-hand: «once the contractor accept an offer: 1-all the other offer states gets a notification as
-- refused or better status (not picked) … 4-now the chat should open between them with on top about this project» and «of
-- course a notifcation should be sent for every sngle action»; then «go on» to the plan (.git/mokawlon-2a/phone/
-- PLAN-accept-offer.md, batch 1).
--
-- 1. NOT PICKED IS NOT REFUSED. A hire rejects every pending rival in the same statement (trg_application_approval, 0324), and
--    the row said what a single «رفض» says: `rejected` and `decided_at`, nothing more. The rival UPDATE now also stamps
--    `applications.lost_to_hire_at`, the moment a hire of another quote turned this one out. NULL for a quote refused on its
--    own, for one the loader wrote (Firebase recorded no reason), and for every quote that is not rejected (the CHECK). The
--    mark goes with the state, not with a door: whatever moves a quote out of `rejected` clears it in the same row
--    (applications_lost_to_hire_follows, a BEFORE trigger), so a re-filing (application_requote), the customer moving it back
--    (application_decide) and an owner's UPDATE all leave none behind, and no door has to remember it. Measured first the
--    other way: two doors clearing it by hand, and the CHECK refused 0040's owner UPDATE of a turned-out quote to approved,
--    a path neither door is. The app role writes nothing on it (applications' writes are granted column by column, 0308);
--    its quotes' readers read it with the row.
--    The rivals' notice says so: «لم يتم اختيار عرضك» / «اختار <name> عرضًا آخر لمشروع "<label>"، شكرًا لك على عرضك». The
--    winner is never named to them. A single «رفض» keeps Firebase's «لم يتم قبول عرضك» / «اعتذر <name> عن عرضك على هذا الطلب».
-- 2. A RIVAL'S VISIT ENDS WITH ITS QUOTE. A proposed or confirmed site visit on a rival's quote stayed as it was: its door
--    refuses a quote that is not live (0263), so nobody could move it again, and the rival's card kept a confirmed visit as a
--    commitment. The rival UPDATE sets that visit to 'none' (its moment and its proposer stay on the row), and the rival's
--    one notice says it: «… وأُلغيت المعاينة، شكرًا لك على عرضك». One notice, not two.
-- 3. THE PICKED ONE IS TOLD WHERE TO TALK. The project's chat is opened first (as before: as the customer, by the hire), then
--    the winner's notice opens it: target 'chat' and the thread's id, 0449's shape (the app opens the chat for any notice that
--    names one, whatever its type), type applicationUpdate as before (the offers switch). «تم قبول عرضك» / «<name> قبل عرضك
--    على مشروع "<label>"، ابدأ المراسلة الآن» («هذا المشروع» for a project with blank details, a loaded one's). A decision
--    with no caller would have no chat (conversation_open needs one) and its notice would open the project; none reaches the
--    news today (outside ETL mode the door is the customer's alone), and the fallback stays so the notice can never name a
--    chat that is not there. And the chat is marked told (`opened_told_at`, 0477): «تواصل جديد» ten minutes on, about the
--    chat this hire opened, would be a second push for one event.
-- 4. INVITED AND NEVER QUOTED: told a contractor was chosen, as 0469 tells them each other change of the project. «تم اختيار
--    مقاول للمشروع» / «اختار <name> مقاولًا لمشروع "<label>" الذي دُعيت إليه، ولم يعد يستقبل عروضًا»; requestUpdate, the
--    customer the actor, the project the target; 0469's set (an invitation, and no quote of theirs at all).
-- 5. ONE NOTICE PER PERSON. A rival who had saved the project was told twice: 0472's saver notice fires on the project's move to
--    inProgress, inside the hire and after the rivals' rejection, and its exclusion (a pending or approved quote) no longer
--    covered them. It now also passes over a quote this transaction's hire turned out (lost_to_hire_at = now()). An invitee who
--    saved the project is passed over by 0472 already (an invitation), and is told by 4.
-- Not told, as before: the customer (they acted), a deleted account (0464), and anything in ETL mode.
--
-- COST: no index. The column is NULL on every row but a turned-out quote's, and its readers already hold the row (a
-- contractor's own quotes, a project's quotes, each by its own index). The hire's new statements read the project's quotes
-- and invitations by their keys, and the chat by its id.

-- Up Migration

ALTER TABLE applications
  ADD COLUMN lost_to_hire_at timestamptz,
  ADD CONSTRAINT applications_lost_to_hire_rejected CHECK (lost_to_hire_at IS NULL OR status = 'rejected');
COMMENT ON COLUMN applications.lost_to_hire_at IS
  '0479: when a hire of another quote on the same project turned this one out (trg_application_approval). NULL for a quote refused on its own, a loaded one, and any quote not rejected: a status that leaves rejected clears it (applications_lost_to_hire_follows).';

-- The mark goes with the state (1). Only when the status is written, so a mark written alone on a quote that is not rejected
-- still meets the CHECK; and only when there is a mark to clear (the WHEN), so every other update pays nothing. Not a definer:
-- it reads nothing, and writes only the row it is given.
CREATE FUNCTION trg_applications_lost_to_hire_follows() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.lost_to_hire_at := NULL;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_applications_lost_to_hire_follows() IS
  '0479: a quote whose status is written to anything but rejected is no longer one a hire turned out (lost_to_hire_at cleared). Fired by applications_lost_to_hire_follows.';
REVOKE ALL ON FUNCTION trg_applications_lost_to_hire_follows() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER applications_lost_to_hire_follows BEFORE UPDATE OF status ON applications
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM 'rejected' AND NEW.lost_to_hire_at IS NOT NULL)
  EXECUTE FUNCTION trg_applications_lost_to_hire_follows();

-- trg_application_approval: the rival UPDATE stamps lost_to_hire_at and ends a live visit (1, 2). The rest is 0324's.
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
    --
    -- AND IT IS SAID WHY (0479): turned out by this hire, `lost_to_hire_at`, which a single «رفض» never writes; and a visit
    -- still proposed or confirmed on the quote ends with it (its door refuses a quote that is not live, so nothing else can).
    IF NOT app_is_etl() THEN
      UPDATE applications
         SET status = 'rejected', decided_at = now(), lost_to_hire_at = now(),
             visit_status = CASE WHEN visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status
                                 ELSE visit_status END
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
REVOKE ALL ON FUNCTION trg_application_approval() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- application_decide: 0261's, with its news rewritten (1, 3, 4).
CREATE OR REPLACE FUNCTION application_decide(p_application uuid, p_status application_status)
 RETURNS application_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE;
  decider_name text; opened uuid;
  label_ text; place_ text; visits_ uuid[] := '{}';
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
    -- A BLOCKED PAIR IS NOT HIRED (0260, Elsaid's decision). Either direction: the block is
    -- symmetric, and the one a real contractor sets is the one that lands here. 0259 hired
    -- and withheld the thread, which left the winner told «يمكنك الآن التواصل معه مباشرة»
    -- about a channel the same transaction had declined to open (`mokawlon-c8`).
    -- NOT ON THE ETL PATH (0261, Elsaid's decision). A block is 2026 policy; a loaded hire
    -- is 2024 history — it happened, Firebase told both people, and a block set since then
    -- protects nobody by refusing the row. Refusing would also abort the whole load at the
    -- first such pair (batch 20: one load transaction). The other guards stay on every path:
    -- two live hires on one project, or a withdrawn quote moving to approved, is corrupt data
    -- wherever it comes from.
    IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
      RAISE EXCEPTION 'one of you has blocked the other; this quote cannot be hired'
        USING ERRCODE = '23514', CONSTRAINT = 'hire_blocked';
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

  -- 0479: the rivals holding a visit still proposed or confirmed, read before the hire ends it, for the one line each is
  -- told. Under the project's lock, which the visit door takes first too, so none moves between this read and the hire.
  IF p_status = 'approved' THEN
    SELECT coalesce(array_agg(o.id), '{}') INTO visits_
      FROM applications o
     WHERE o.request_id = a.request_id AND o.id <> a.id AND o.status = 'pending'
       AND o.visit_status IN ('proposed', 'confirmed');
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

  -- 0479: the project in a notice's words, «مشروع "<its details cut at 40, at a word>"», or «هذا المشروع» when blank.
  label_ := notice_cut(app_trim(r.details), 40);
  place_ := CASE WHEN nullif(label_, '') IS NULL THEN 'هذا المشروع' ELSE 'مشروع "' || label_ || '"' END;

  IF p_status = 'approved' THEN
    -- The thread FIRST (0479), so the winner's notice can open it. A blocked pair never reaches here
    -- (refused above), so the promise in the notice is always kept. `conversation_open`
    -- derives its caller, which is the customer here; returns the existing thread if the
    -- two already have one. Marked told: the winner's notice is its news, so 0477's sweep
    -- says nothing of it ten minutes on.
    IF app_account_id() IS NOT NULL THEN
      opened := conversation_open(a.contractor_id, left(r.details, 200), r.id);
      UPDATE conversations SET opened_told_at = now() WHERE id = opened AND opened_told_at IS NULL;
    END IF;
    -- The winner, opening that chat (0479; with no session there is none, and it opens the project).
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'تم قبول عرضك',
            decider_name || ' قبل عرضك على ' || place_ || '، ابدأ المراسلة الآن',
            (CASE WHEN opened IS NULL THEN 'request' ELSE 'chat' END)::notification_target, coalesce(opened, r.id),
            r.customer_id, false);
    -- The rivals: everyone THIS hire turned out. `lost_to_hire_at = now()` is this transaction's
    -- stamp; a quote rejected earlier, on its own or by an earlier hire, keeps its own and is not
    -- told twice. Not picked, which is not refused (0479): the winner is not named to them, and a
    -- visit the hire ended is said in the same line.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT o.contractor_id, 'applicationUpdate', 'لم يتم اختيار عرضك',
           'اختار ' || decider_name || ' عرضًا آخر ل' || place_
             || CASE WHEN o.id = ANY (visits_) THEN ' وأُلغيت المعاينة' ELSE '' END || '، شكرًا لك على عرضك',
           'request', r.id, r.customer_id, false
      FROM applications o
     WHERE o.request_id = r.id AND o.id <> a.id
       AND o.status = 'rejected' AND o.lost_to_hire_at = now();
    -- And every contractor invited to quote who never did, 0469's set (an invitation and no quote at
    -- all): the project they were asked to price has its contractor (0479).
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT i.contractor_id, 'requestUpdate', 'تم اختيار مقاول للمشروع',
           'اختار ' || decider_name || ' مقاولًا ل' || place_ || ' الذي دُعيت إليه، ولم يعد يستقبل عروضًا',
           'request', r.id, r.customer_id, false
      FROM request_invitations i
     WHERE i.request_id = r.id AND i.contractor_id <> r.customer_id
       AND NOT EXISTS (SELECT 1 FROM applications o WHERE o.request_id = r.id AND o.contractor_id = i.contractor_id);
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
END $$
;

REVOKE ALL ON FUNCTION application_decide(uuid, application_status) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status) TO mokawlon_app;

-- trg_saved_project_tells_savers: 0472's, and a quote this hire turned out is told by the hire (5).
CREATE OR REPLACE FUNCTION trg_saved_project_tells_savers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  was_ boolean := OLD.status = 'open' AND OLD.deleted_at IS NULL AND OLD.owner_visible;
  now_ boolean := NEW.status = 'open' AND NEW.deleted_at IS NULL AND NEW.owner_visible;
  title_ text;
BEGIN
  IF app_is_etl() OR was_ IS NOT DISTINCT FROM now_ THEN RETURN NULL; END IF;
  title_ := CASE WHEN now_ THEN 'عاد مشروع محفوظ متاحًا' ELSE 'مشروع محفوظ لم يعد متاحًا' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT s.account_id, 'requestUpdate', title_,
         'المشروع "' || notice_cut(NEW.details, 40) || '" الذي حفظته '
           || CASE WHEN now_ THEN 'معروض من جديد.' ELSE 'لم يعد معروضًا.' END,
         'request', NEW.id, true
    FROM saved_requests s
   WHERE s.request_id = NEW.id
     AND s.account_id IS DISTINCT FROM NEW.customer_id
     AND s.account_id IS DISTINCT FROM app_account_id()
     -- 0479: and a quote this transaction's hire turned out, whose contractor the hire tells.
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = NEW.id AND a.contractor_id = s.account_id
                      AND (a.status IN ('pending', 'approved') OR a.lost_to_hire_at = now()))
     AND NOT EXISTS (SELECT 1 FROM request_invitations i WHERE i.request_id = NEW.id AND i.contractor_id = s.account_id)
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = s.account_id AND n.target_id = NEW.id AND n.title = title_
                        AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_saved_project_tells_savers() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
