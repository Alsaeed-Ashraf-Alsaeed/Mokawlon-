-- Up Migration
-- منصة مقاولون — 0485: an offer a hire of another offer turned out is closed for good, and is never sent again.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 18 Nov 2026, first-hand: «if the user picked another offer all the other offers should be closed and can't be
-- modified and they should be closed too», then «go on» to the plan (.git/mokawlon-2a/rivals/PLAN-not-picked-is-closed.md),
-- whose two picks were: a quote the customer refused ON ITS OWN («رفض», nobody hired) keeps today's rule and is re-filed while
-- the project is open; the word on a turned-out quote stays «لم يُختر».
--
-- WHAT HELD IT BEFORE: only the project's state. A hire moves the project to inProgress (trg_application_approval), and
-- application_requote refuses a project that is not open, so a turned-out quote could not be re-filed while the hire stood. But
-- nothing said the quote itself was closed: an un-hire (approved -> pending, which application_decide allows and the trigger
-- answers by putting the project back to open) made every quote that hire had turned out re-fileable again, each one
-- «لم يُختر» on the contractor's screen and pending on the customer's. The app's journey line said the same thing in words:
-- «يمكنك تعديل عرضك وإرساله من جديد ما دام المشروع مفتوحًا», read off the project alone.
--
-- NOW THE QUOTE SAYS IT: `lost_to_hire_at` (0479) is the mark a hire leaves on the quotes it turned out, and a marked quote is
-- not re-filed, whatever the project's state: `quote_not_picked`, asked after `quote_refilable` (so a pending or approved quote
-- keeps its own answer) and BEFORE `project_open` (so the contractor is told the reason that is theirs, and the answer does not
-- change when the project reopens). Read from the quote's own row, already held FOR UPDATE: no new lock, no new read.
--
-- WHAT STILL CLEARS THE MARK is unchanged (applications_lost_to_hire_follows, 0479): the customer moving the quote back to
-- pending themselves (application_decide rejected -> pending; not on the API today) or an owner's UPDATE. That is the
-- customer's decision to reconsider, not the contractor's to send again.
--
-- NOTICES: none. A refusal changes nothing, so there is nobody to tell (AGENTS.md: a notice follows an action).
-- COST: none. The check reads a column of the row the door already locked.

CREATE OR REPLACE FUNCTION application_requote(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; r requests%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 're-filing needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked which quote ids are real. It said 42501 here and
    -- 23503 above — the oracle 0256 closed on `request_complete`, in the same family.
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  -- 0444: the contractor's account row FOR SHARE, then AN ACCOUNT THAT HAS LEFT RE-FILES NO QUOTE (the gate's two statements).
  -- After the quote's own lock and the check that it is the caller's, so only one's own quote reaches the refusal.
  PERFORM 1 FROM accounts WHERE id = a.contractor_id FOR SHARE;
  IF NOT app_is_etl() AND EXISTS (SELECT 1 FROM accounts WHERE id = a.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
  IF a.status NOT IN ('rejected', 'withdrawn') THEN
    RAISE EXCEPTION 'only a rejected or withdrawn quote is re-filed; this one is %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_refilable';
  END IF;
  -- 0485: A QUOTE ANOTHER WAS PICKED OVER STAYS CLOSED (the owner, 18 Nov 2026). Before the project's state, so it does not
  -- depend on it: an un-hire reopens the project, and this quote is still the one the customer did not pick.
  IF a.lost_to_hire_at IS NOT NULL THEN
    RAISE EXCEPTION 'the customer picked another quote on this project; this one is closed'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_not_picked';
  END IF;
  -- 0444: the project FOR SHARE, as the gate reads it: a deletion of its customer that is still open holds it FOR UPDATE (0398),
  -- so this waits and reads it closed; a re-file that holds it first is waited for, and its contractor is told of the closing.
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR SHARE;
  IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  -- Undecided again, so without the moments of the decision and the withdrawal
  -- it is undoing: a pending row carrying `decided_at` reads as decided to
  -- anything that asks (`mokawlon-2f`).
  UPDATE applications SET status = 'pending', decided_at = NULL, withdrawn_at = NULL
   WHERE id = p_application;
END $$;
-- As installed (0257): the app's door, and nobody else's.
REVOKE ALL ON FUNCTION application_requote(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_requote(uuid) TO mokawlon_app;
