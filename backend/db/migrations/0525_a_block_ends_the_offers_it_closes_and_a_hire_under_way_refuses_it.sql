-- Up Migration
-- منصة مقاولون — 0525 (offrw, the block batch, BL1): a block between a customer and a contractor ENDS the contractor's waiting offers and tells both, is REFUSED in either direction while a hire is under way between the two, and voids the property or goods question «تم الاتفاق؟» between the pair; a block-ended offer is closed for good; `application_requote` is dropped.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 27 and 28 Nov 2026, first-hand (the plan: .git/mokawlon-2a/offrw-plan/block/PLAN.md, v2.4, every sentence below approved by him word for word):
--   * rule 1 (BL2, not here): a blocked contractor cannot apply;
--   * rule 2: a customer's block ENDS the blocked contractor's pending offers on his projects, and both sides are told;
--   * rule 3: a customer cannot block the contractor he HIRED while the project is under way («cancel the project first»);
--   * «1b-the contractor can't block a user if they are in a hired job, so tell them you can't block but report them» (rule 3 MIRRORED: `block_working`);
--   * «1-a»: a contractor's block withdraws his own pending offers on the blocked customer's projects, as if he pulled them, and the customer is told;
--   * «3-a», NEUTRAL: the property or goods question «تم الاتفاق؟» between a blocked pair is cancelled by the block, and the person who was blocked is told;
--   * «4-a»: lifting a block restores nothing: a block-ended offer stays closed.
-- Every function below is RESTATED FROM ITS LIVE TEXT (`pg_get_functiondef` on a database built from every migration before this one: 0521's `trg_blocks_tell`).
--
-- 1. `applications.closed_by_block_at`. A block-ended offer is `rejected` plus this mark, as 0479's `lost_to_hire_at` marks an offer a hire turned out: no new status (an enum value is
--    not usable in the deploy that adds it), the chip «ملغي» is widened by the readers, and 0510's closed-terms trigger keeps working. The CHECK says a mark only ever stands on a
--    rejected offer no hire turned out; the app role writes none of it (a new column has no UPDATE grant: its writer is the block trigger, a definer).
--    `trg_applications_block_closed_stays` (BEFORE UPDATE OF status) refuses to move such an offer out of `rejected` (`block_closed`, outside the loader): an unblock revives nothing (the DELETE
--    branch below only writes a notice), and neither does the customer's «reconsider» (`application_decide … 'pending'`, which 0510 left open for an offer he refused himself).
--
-- 2. `trg_blocks_tell`, the one place every writer of `blocks` reaches (M2, M2b, direct SQL by the app role; the loader returns at once, history keeps its state, 0261). THE ORDER IS THE CONTRACT:
--      a. every lock FIRST, the house order, account then project: BOTH accounts of the pair FOR NO KEY UPDATE in id order (it conflicts with the FOR SHARE a first offer's door takes on its
--         contractor's account, `quote_send_lock`, and with the FOR SHARE the deal's proposal takes on the person named, which an in-flight offer or proposal can hold while its row is not
--         yet visible to this statement), then every project holding a pending or hired offer of the pair, either direction, FOR NO KEY UPDATE in id order (0521's statement, unchanged);
--      b. then the TWO REFUSALS, both 23514, in this order, before anything is written: `block_working` FIRST (the hired contractor blocks the customer who hired him: a cancel can lift rule 3 and
--         never this one, so a pair hired both ways is told this one first), then `block_hired` (the customer blocks the contractor she hired). Each raises a CONSTRAINT of its own name with a
--         DETAIL that is a JSON object, `{"projectId":…,"label":…}`: the hire's project, and its text cut at a word at 40 (the first hire by `hired_at, id` when there are several). `block_hired`
--         gives the customer's OWN project's text; `block_working` gives it only when the project is one the hired contractor may read (`request_shown`, the view the contractor's pages read: an
--         EXISTS on the view, because a plain SELECT on `requests` here would read as the owner, whom row security does not bind, and leak the text of a project its suspended customer hides),
--         and is not raised at all for a customer whose account is deleted (a deleted person's block is allowed);
--      c. then the writes: the customer's block ends the blocked contractor's pending offers on the blocker's projects (`rejected`, `decided_at`, `closed_by_block_at`, a live visit ended), and the
--         contractor is told ONCE PER OFFER on a project he may read, with NO ACTOR (`actor_id` NULL, `by_system`): a notice that names the customer as actor is hidden by the inbox from a contractor who
--         has also blocked him (notifications.ts's filter), and «tell both sides» is the owner's; the customer is told ONCE PER BLOCK, with no actor either (it would vanish from the very person who
--         acted), one notice whether one offer or several, and opening «طلباتي» when several. Then the contractor's block withdraws his own pending offers on the blocked customer's projects
--         (`withdrawn`, no withdrawal meter), and the customer is told in `application_withdraw`'s words, with no actor. Then 0521's visit ending for what is left (a hired offer of a completed or cancelled
--         project). Then the open «تم الاتفاق؟» proposals between the pair on a property or a good are voided as `account_delete` voids them (0435), and ONLY the person who was BLOCKED is told
--         (the owner of the ad when the buyer blocked him, the buyer when the owner did), once per ad, with 0520's trigger on the state change waking the chat by itself. Then the anonymous 0467 notice
--         goes to the blocked person ONLY when no offer notice was written to him above.
--    No lock is taken on the ads. The deal doors lock the ad first and the deal's row second, and the proposal takes the person named FOR SHARE after the ad: a lock on the ad taken here, after the
--    accounts, could meet a proposal that holds the ad and waits for the account this holds (40P01), and taken before them could meet `account_delete` the other way round. The deal's row is
--    the thing written, and the UPDATE below waits for a door holding it and then re-reads the state (an answer or a withdrawal that committed first leaves nothing to void); a proposal still in
--    flight is serialised by the account lock above, so it is either committed and voided by the statement after it, or refused `blocked` once this commits (tests, both orders).
--    The DELETE branch (a lift) writes ONE notice and updates NOTHING: «ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.» while no block stands the other way, without its second half while one does;
--    to the contractor of a block-ended offer on the lifter's projects it adds that the offer does not return.
--
-- 3. `application_requote(uuid)` is DROPPED (the review, L2): nothing calls it (core, api, etl, webapp and the app have no call, and no function body names it; the ten db tests that called it as the
--    app role are edited in this batch). It was the one function that took a quote's lock before an account's, so with it gone every account-locker takes its account FIRST, which this trigger now relies on.
--
-- THE ETL: the new trigger fires on UPDATE and never on INSERT, so it joins the ones the loader's verifier T plans for or excuses (src/transitions.mjs): the loader never writes the mark and it returns under ETL.
-- No index: the lookups are by keys that exist (`engagements_open (contractor_id, …)`, `applications_mine`, `applications_request_id_contractor_id_key`, the deals' own keys), and none of them is new.

-- (1) The mark, its CHECK, and the trigger that keeps it.
ALTER TABLE applications ADD COLUMN closed_by_block_at timestamptz;
ALTER TABLE applications
  ADD CONSTRAINT applications_closed_by_block_rejected CHECK (closed_by_block_at IS NULL OR (status = 'rejected' AND lost_to_hire_at IS NULL));
COMMENT ON COLUMN applications.closed_by_block_at IS
  '0525: when the customer''s block ended this offer (trg_blocks_tell). Only ever on a rejected offer no hire turned out (the CHECK); closed for good: its status never moves again outside the loader (applications_block_closed_stays). NULL for every other offer.';

CREATE FUNCTION trg_applications_block_closed_stays() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'an offer a block ended stays closed: lifting the block does not bring it back'
    USING ERRCODE = '23514', CONSTRAINT = 'block_closed';
END $$;
COMMENT ON FUNCTION trg_applications_block_closed_stays() IS
  '0525: an offer the customer''s block ended (closed_by_block_at) keeps its status for good, outside the loader (the owner, 28 Nov 2026, Q4: a lift restores nothing). Fired by applications_block_closed_stays.';
REVOKE ALL ON FUNCTION trg_applications_block_closed_stays() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER applications_block_closed_stays BEFORE UPDATE OF status ON applications
  FOR EACH ROW WHEN (OLD.closed_by_block_at IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION trg_applications_block_closed_stays();

-- (2) The block's trigger, from 0521's live text.
CREATE OR REPLACE FUNCTION public.trg_blocks_tell()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- WHAT THE CONTRACTOR'S NOTICE (S11) CALLS A PROJECT THAT HAS NO TEXT: ONE constant, so the owner's answer to «هذا المشروع» or another word is a one-line change here. (The customer's own notice,
  -- S14, says «أحد مشاريعك» for the same case: it is his project; this one is not the contractor's.) It is the owner's to decide; kept as the house's word in `application_decide`'s notices until he does.
  no_text_ constant text := 'هذا المشروع';
  hire_ uuid; hire_label_ text;
  told_ int := 0; visits_ int := 0; one_application_ uuid; one_request_ uuid; one_label_ text; who_ text;
  reverse_ boolean; closed_ int;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    -- (a) EVERY LOCK FIRST. Both accounts of the pair, in id order: an offer's first send (`quote_send_lock`) and a deal's proposal hold the account of the person acting FOR SHARE before their row exists,
    -- so this waits for them, and the statements after it read what they wrote (READ COMMITTED: a statement of its own each). Then every project holding a pending or hired offer of the pair, either
    -- direction, in id order (0521's statement): a hire or a visit in flight holds its project's row.
    PERFORM 1 FROM accounts a WHERE a.id IN (NEW.blocker_id, NEW.blocked_id) ORDER BY a.id FOR NO KEY UPDATE;
    PERFORM 1 FROM requests q
      WHERE q.id IN (SELECT a.request_id FROM applications a JOIN requests r2 ON r2.id = a.request_id
                      WHERE a.status IN ('pending', 'approved')
                        AND ((r2.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id)
                          OR (r2.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id)))
      ORDER BY q.id FOR NO KEY UPDATE;

    -- (b) THE TWO REFUSALS, before anything is written. The MIRROR first: the contractor hired on a project of the blocked customer's that is still under way (an engagement neither completed nor
    -- cancelled, the project `inProgress` and not deleted; the customer's account not deleted). The label is the project's text only where `request_shown` shows it.
    SELECT r.id, CASE WHEN EXISTS (SELECT 1 FROM request_shown s WHERE s.id = r.id) THEN coalesce(notice_cut(app_trim(r.details), 40), '') ELSE '' END
      INTO hire_, hire_label_
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.contractor_id = NEW.blocker_id AND e.completed_at IS NULL AND e.cancelled_at IS NULL
       AND r.status = 'inProgress' AND r.deleted_at IS NULL AND r.customer_id = NEW.blocked_id
       AND EXISTS (SELECT 1 FROM accounts cu WHERE cu.id = r.customer_id AND cu.deleted_at IS NULL)
     ORDER BY e.hired_at, e.id LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'a contractor cannot block the customer who hired him while the project is under way'
        USING ERRCODE = '23514', CONSTRAINT = 'block_working', DETAIL = json_build_object('projectId', hire_, 'label', hire_label_)::text;
    END IF;
    -- Then rule 3: the customer blocks the contractor she hired, on her own project, in exactly the state `request_cancel` accepts.
    SELECT r.id, coalesce(notice_cut(app_trim(r.details), 40), '')
      INTO hire_, hire_label_
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.contractor_id = NEW.blocked_id AND e.completed_at IS NULL AND e.cancelled_at IS NULL
       AND r.status = 'inProgress' AND r.deleted_at IS NULL AND r.customer_id = NEW.blocker_id
     ORDER BY e.hired_at, e.id LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'a customer cannot block the contractor of a project under way; cancel the project first'
        USING ERRCODE = '23514', CONSTRAINT = 'block_hired', DETAIL = json_build_object('projectId', hire_, 'label', hire_label_)::text;
    END IF;

    -- (c) THE WRITES. Rule 2: the customer's block ends the blocked contractor's pending offers on the blocker's projects, closed for good. One statement: the offers' state is read before the update
    -- (whether a visit was live), the contractor is told once per offer on a project he may read (`request_shown`), with no actor, and the count and the visit clause the customer's one notice needs come out of it.
    WITH was AS (
      SELECT a.id, a.request_id, a.visit_status IN ('proposed', 'confirmed') AS live
        FROM applications a JOIN requests r ON r.id = a.request_id
       WHERE r.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id AND a.status = 'pending'),
    ended AS (
      UPDATE applications a
         SET status = 'rejected', decided_at = now(), closed_by_block_at = now(),
             visit_status = CASE WHEN w.live THEN 'none'::visit_status ELSE a.visit_status END
        FROM was w
       WHERE a.id = w.id AND a.status = 'pending'
      RETURNING a.id AS application_id, a.request_id, w.live),
    shown AS (
      SELECT e.application_id, e.request_id, e.live, r.details, r.poster_first_name
        FROM ended e JOIN requests r ON r.id = e.request_id
       WHERE EXISTS (SELECT 1 FROM request_shown s WHERE s.id = r.id)),
    told AS (
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
      SELECT NEW.blocked_id, 'applicationUpdate', 'تم إلغاء عرضك بسبب الحظر',
             'تم إلغاء عرضك على '
               || CASE WHEN nullif(notice_cut(app_trim(s.details), 40), '') IS NULL THEN no_text_ ELSE 'مشروع "' || notice_cut(app_trim(s.details), 40) || '"' END
               || ' بسبب حظر ' || notice_first_name(s.poster_first_name) || ' لك'
               || CASE WHEN s.live THEN '، وأُلغيت المعاينة' ELSE '' END
               || '، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع',
             'request', s.request_id, NULL, true, s.application_id
        FROM shown s
      RETURNING 1)
    SELECT count(*)::int, count(*) FILTER (WHERE live)::int, (array_agg(application_id ORDER BY application_id))[1], (array_agg(request_id ORDER BY application_id))[1]
      INTO told_, visits_, one_application_, one_request_
      FROM shown;
    -- The customer, who acted, is told ONCE for the whole block, with no actor (so it is not hidden from him by his own block).
    IF told_ > 0 THEN
      SELECT coalesce(nullif(app_trim(c.name), ''), 'أحد المستخدمين') INTO who_ FROM accounts c WHERE c.id = NEW.blocked_id;
      IF told_ = 1 THEN
        SELECT nullif(notice_cut(app_trim(r.details), 40), '') INTO one_label_ FROM requests r WHERE r.id = one_request_;
        INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
        VALUES (NEW.blocker_id, 'applicationUpdate', 'تم إلغاء عرض بسبب الحظر',
                'تم إلغاء عرض ' || who_ || ' على ' || CASE WHEN one_label_ IS NULL THEN 'أحد مشاريعك' ELSE 'مشروع "' || one_label_ || '"' END
                  || ' بسبب حظرك لهذا الحساب' || CASE WHEN visits_ > 0 THEN '، وأُلغيت المعاينة' ELSE '' END
                  || '. لن يعود العرض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذا المشروع مرة أخرى',
                'request', one_request_, NULL, true, one_application_);
      ELSE
        INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
        VALUES (NEW.blocker_id, 'applicationUpdate', 'تم إلغاء عروض بسبب الحظر',
                'تم إلغاء عروض ' || who_ || ' على مشاريعك بسبب حظرك لهذا الحساب' || CASE WHEN visits_ > 0 THEN '، وأُلغيت المعاينات' ELSE '' END
                  || '. لن تعود العروض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذه المشاريع مرة أخرى',
                'myRequests', NULL, true);
      END IF;
    END IF;

    -- The contractor's block (the owner, 28 Nov, 1a = a): his own pending offers on the blocked customer's projects are WITHDRAWN as if he pulled them (no withdrawal meter), and the customer is told
    -- in `application_withdraw`'s words, with no actor, once per offer.
    WITH was AS (
      SELECT a.id, a.request_id, a.visit_status IN ('proposed', 'confirmed') AS live
        FROM applications a JOIN requests r ON r.id = a.request_id
       WHERE r.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id AND a.status = 'pending'),
    gone AS (
      UPDATE applications a
         SET status = 'withdrawn', withdrawn_at = now(),
             visit_status = CASE WHEN w.live THEN 'none'::visit_status ELSE a.visit_status END
        FROM was w
       WHERE a.id = w.id AND a.status = 'pending'
      RETURNING a.id AS application_id, a.request_id, w.live)
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    SELECT r.customer_id, 'applicationUpdate', 'تم سحب أحد العروض',
           'تم سحب عرض ' || coalesce(nullif(app_trim(c.name), ''), 'أحد المستخدمين') || ' على طلبك'
             || CASE WHEN g.live THEN ' وأُلغيت المعاينة' ELSE '' END,
           'request', g.request_id, NULL, true, g.application_id
      FROM gone g JOIN requests r ON r.id = g.request_id JOIN accounts c ON c.id = NEW.blocker_id
     WHERE r.deleted_at IS NULL AND r.customer_id <> NEW.blocker_id;

    -- 0521 (case 5.3): A BLOCK ENDS EVERY LIVE VISIT BETWEEN THE PAIR that is still live: what the two statements above did not close, a hired offer of a completed or cancelled project.
    UPDATE applications a SET visit_status = 'none'
      FROM requests r2
     WHERE r2.id = a.request_id AND a.status IN ('pending', 'approved') AND a.visit_status IN ('proposed', 'confirmed')
       AND ((r2.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id)
         OR (r2.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id));

    -- Q3 (a): the open «تم الاتفاق؟» proposals between the pair, on a property or a good, are VOIDED as `account_delete` voids them (0435); 0520's trigger on the state change reads the proposal's notice
    -- and wakes the chat. Only the person who was BLOCKED is told, once per ad, in neutral words: the owner of the ad when the buyer blocked him (S25), the buyer when the owner did (S26).
    WITH vp AS (
      UPDATE property_deals d SET state = 'voided', answered_at = now()
       WHERE d.state = 'proposed'
         AND ((d.owner_id = NEW.blocker_id AND d.taker_id = NEW.blocked_id) OR (d.owner_id = NEW.blocked_id AND d.taker_id = NEW.blocker_id))
      RETURNING d.owner_id, d.property_id AS advert_id, d.property_title AS title, 'property'::notification_target AS kind,
                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat),
    vl AS (
      UPDATE listing_deals d SET state = 'voided', answered_at = now()
       WHERE d.state = 'proposed'
         AND ((d.owner_id = NEW.blocker_id AND d.taker_id = NEW.blocked_id) OR (d.owner_id = NEW.blocked_id AND d.taker_id = NEW.blocker_id))
      RETURNING d.owner_id, d.listing_id AS advert_id, d.listing_title AS title, 'listing'::notification_target AS kind,
                deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat),
    v AS (
      SELECT owner_id, advert_id, title, kind, chat FROM vp
      UNION ALL
      SELECT owner_id, advert_id, title, kind, chat FROM vl)
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
    SELECT NEW.blocked_id, 'system', 'أُلغي طلب التأكيد',
           CASE WHEN v.owner_id = NEW.blocked_id
                THEN 'أُلغي طلب تأكيد أخذ «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.'
                ELSE 'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.title, 40) || '».' END,
           CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target WHEN v.owner_id = NEW.blocked_id THEN v.kind END,
           CASE WHEN v.chat IS NOT NULL THEN v.chat WHEN v.owner_id = NEW.blocked_id THEN v.advert_id END,
           CASE WHEN v.chat IS NULL AND v.owner_id <> NEW.blocked_id THEN 'myChats'::notification_place END,
           NULL, true
      FROM v
     ORDER BY v.kind, v.advert_id;

    -- 0467's anonymous notice: ONLY when no offer notice went to the blocked person above (a contractor told of an ended offer is not also told «تم حظرك»).
    IF told_ = 0 THEN
      INSERT INTO notifications (account_id, type, title, body, by_system)
      VALUES (NEW.blocked_id, 'system', 'تم حظرك',
              'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.', true);
    END IF;
  ELSE
    -- A LIFT writes ONE notice and updates nothing. «ويمكنكما التواصل من جديد» is false while the OTHER direction's block stands, so it is asked first; then, independently, the receiver
    -- who is the contractor of an offer a block ended on the lifter's projects is told that offer does not return (one, or several).
    reverse_ := EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = OLD.blocked_id AND b.blocked_id = OLD.blocker_id);
    -- ONE «told» predicate (the plan's L3): an offer on a project the receiver may not read (taken down, deleted, its customer hidden) was ended and TOLD NOBODY by the block (B9), so the lift does not name it either (`request_shown`, as rule 2's notices).
    SELECT count(*)::int INTO closed_
      FROM (SELECT 1 FROM applications a JOIN requests r ON r.id = a.request_id
             WHERE r.customer_id = OLD.blocker_id AND a.contractor_id = OLD.blocked_id AND a.closed_by_block_at IS NOT NULL
               AND EXISTS (SELECT 1 FROM request_shown s WHERE s.id = r.id) LIMIT 2) x;
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (OLD.blocked_id, 'system', 'أُلغي حظرك',
            CASE WHEN reverse_ THEN 'ألغى أحد المستخدمين حظرك.' ELSE 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.' END
              || CASE WHEN closed_ = 0 THEN '' WHEN closed_ = 1 THEN ' أما العرض الذي أُلغي بسبب الحظر فلا يعود.' ELSE ' أما العروض التي أُلغيت بسبب الحظر فلا تعود.' END,
            true);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_blocks_tell() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (3) The dead door.
DROP FUNCTION application_requote(uuid);
