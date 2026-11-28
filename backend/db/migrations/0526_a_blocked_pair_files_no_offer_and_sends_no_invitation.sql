-- Up Migration
-- منصة مقاولون — 0526 (offrw, the block batch, BL2): the doors where a pair that blocks each other is let in again are shut: a contractor whom the customer blocked files no offer on his projects (`apply_blocked`), nor does one who blocked the customer (`apply_i_blocked`); a customer invites no contractor he blocked (`invitation_blocked`), nor one who blocked him (`invitation_blocked_them`), nor one whose offer his block ended (`invitation_quote_blocked`); and the invite door takes the contractor's account first, so it queues behind a block in flight.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 27 and 28 Nov 2026, first-hand (the plan: .git/mokawlon-2a/offrw-plan/block/PLAN.md, v2.4; rule 1 and Q2 = a): «a blocked contractor cannot apply», and what he reads is the sentence that names the block (S5), the
-- contractor's own block another (S6). BL1 (migration 0525) made a block end the offers that were waiting and closed them for good; this is the other half: no NEW offer, no new invitation, between the pair, and nothing
-- comes back by an unblock for the offer a block ended (`quote_blocked`, a fact of the offer) while the two refusals of the PAIR (`apply_*`, `invitation_blocked*`) are lifted by it (a fact of the pair).
-- Both functions are RESTATED FROM THEIR LIVE TEXT (`pg_get_functiondef` on a database built from every migration up to and including 0525): `trg_applications_gate` (0444's text) and `request_invite` (0521's text).
--
-- 1. THE GATE, `trg_applications_gate` (BEFORE INSERT on `applications`: where every offer is born, holding the contractor's account and the project, 0444). TWO REFUSALS, each a 23514 with a CONSTRAINT of its own name, asked
--    LAST: after the loader's return (a loaded pair keeps its history, 0261), and after `quote_project_shown`, so a project that is closed or not shown answers as it always did (core asks `not_open` before the insert too).
--      * `apply_blocked`: the project's customer blocked the contractor (`blocks (customer, contractor)`);
--      * `apply_i_blocked`: the contractor blocked the project's customer (`blocks (contractor, customer)`).
--    A pair that blocks each other is told the first (the customer's block): the plan's order. `blocks` is read directly: the definer's owner is not bound by `blocks_own` (a policy for the app role).
--    The lock order is unchanged and is what makes this race-free: the gate takes the contractor's account FOR SHARE and the project FOR SHARE, and `trg_blocks_tell` (0525) takes both accounts FOR NO KEY UPDATE first, so an offer in
--    flight is waited for by the block (which then ends it), and an offer started while a block is in flight waits for it and reads it committed (F2, both orders, tested).
--
-- 2. THE INVITATION, `request_invite`. The invitation row is written by this door alone. Changes, each one counted:
--      * K10: THE CONTRACTOR'S ACCOUNT FOR SHARE FIRST, before the pair's advisory lock, the project's KEY SHARE and the offer's FOR SHARE (the house order: account, project, quote; 0511's `request_replace` does the same). It conflicts
--        with the FOR NO KEY UPDATE `trg_blocks_tell` takes on BOTH accounts of the pair, so an invite and a block queue, in either order. It is taken only after `invitation_contractor_shown` (a contractor the directory shows,
--        which anyone may name), so the door still answers a stranger «no such project» and an unknown id «no such contractor» without locking anybody's account. It asks the directory AGAIN right after the lock (the review's K10-1,
--        the same constraint and answer): the first check is read before any lock, so an invitation that waited behind the contractor's deletion or suspension would otherwise invite an account that had left by the time it was let through;
--      * `invitation_blocked`: the caller (the customer) blocked the contractor; `invitation_blocked_them`: the contractor blocked the caller. Asked right after the lock, so they read a block that was in flight. A pair that blocks
--        each other is told the first. NEVER `quote_blocked` on this door (the lead's decision of 28 Nov: that name is the CONTRACTOR's sentence, S21, and the customer would read it);
--      * `invitation_quote_blocked`: the contractor's offer on this project is one a block ENDED (`closed_by_block_at`), asked before the generic refused one (`invitation_quote_refused`: a block-ended offer is `rejected` too), so it
--        survives the lift of the block that ended it (S9: «أُلغي عرض هذا المقاول على هذا المشروع لأنك حظرته، فلا يمكنك دعوته إليه مرة أخرى»).
--    The invitation row an earlier invitation left is KEPT by a block (the plan's decision 7: once per pair for ever, 0345); the invitation's own notice is the only thing the contractor was told. Nothing is written, metered or told
--    for a refusal: each is raised before the meter and the INSERT.
--    The grants are restated, as every restated definer's: the door is the app's, the gate's function nobody's.
--
-- THE LOADER: neither function does anything new for it (`trg_applications_gate` returns at its ETL line before the new checks; `request_invite` returns false at its first line). No trigger moves, so the ETL's trigger
-- inventory (src/transitions.mjs, a list of triggers that fire on UPDATE and never on INSERT) is unchanged. No index: both reads are `blocks`' primary key.

-- (1) The gate, from 0444's text (live): two refusals at its end.
CREATE OR REPLACE FUNCTION public.trg_applications_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE parent requests%ROWTYPE;
BEGIN
  -- 0444: the contractor's account row FOR SHARE, before the project's (accounts first). A deletion of that account that is still
  -- open holds it FOR NO KEY UPDATE, so this waits and the check after the loader's return reads what it decided; a quote that
  -- holds it first is waited for by the deletion, which then withdraws it and tells its customer (0428).
  PERFORM 1 FROM accounts WHERE id = NEW.contractor_id FOR SHARE;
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
  -- 0444: AN ACCOUNT THAT HAS LEFT FILES NO QUOTE. Read after the lock above, so a deletion that was open has committed. The
  -- caller's sign-in ended with it: the refusal is that one (0221's words), which the API answers 401 `session_revoked`.
  IF EXISTS (SELECT 1 FROM accounts WHERE id = NEW.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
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
  -- A PROJECT NOBODY MAY SEE TAKES NO QUOTE (0341, the W-8d review's F1): its customer is deleted or suspended. After
  -- the ETL's return, as every check after that return is, because the load carries quotes filed before a suspension.
  IF parent.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'that project is not shown' USING ERRCODE = '23514', CONSTRAINT = 'quote_project_shown';
  END IF;
  -- 0526 (the owner, 27 and 28 Nov 2026: a blocked contractor cannot apply): A BLOCK BETWEEN THE PAIR TAKES NO NEW OFFER. Asked last, so a project that is closed or not shown answers as it always did, and after the loader's
  -- return, so a pair the loader blocked keeps its history (0261). The customer's block first (`apply_blocked`), then the contractor's own (`apply_i_blocked`): each its own CONSTRAINT, which core maps to a 409 by that name.
  -- The contractor's account and the project are held (above), and `trg_blocks_tell` takes both accounts FOR NO KEY UPDATE before it writes, so a block that is in flight is waited for and a block that committed is read here.
  IF EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = parent.customer_id AND b.blocked_id = NEW.contractor_id) THEN
    RAISE EXCEPTION 'the customer blocked this contractor, who files no quote on the customer''s projects'
      USING ERRCODE = '23514', CONSTRAINT = 'apply_blocked';
  END IF;
  IF EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = NEW.contractor_id AND b.blocked_id = parent.customer_id) THEN
    RAISE EXCEPTION 'this contractor blocked the customer, and files no quote on the customer''s projects'
      USING ERRCODE = '23514', CONSTRAINT = 'apply_i_blocked';
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION trg_applications_gate() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (2) The invitation, from 0521's text (live): the contractor's account first, the two refusals of the pair, and the block-ended offer's own.
CREATE OR REPLACE FUNCTION public.request_invite(p_request uuid, p_contractor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); r requests%ROWTYPE; my_name text; place text; summary text;
  q_status application_status; q_blocked boolean;
BEGIN
  IF app_is_etl() THEN RETURN false; END IF;
  SELECT * INTO r FROM requests WHERE id = p_request;
  -- ONE ANSWER for not-yours, not-there and withdrawn, and for a caller with no session, who owns nothing.
  IF NOT FOUND OR me IS NULL OR r.customer_id IS DISTINCT FROM me OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'no such project of yours' USING ERRCODE = '23503', CONSTRAINT = 'invitation_request_yours';
  END IF;
  IF r.status IS DISTINCT FROM 'open' OR r.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'only an open project takes an invitation' USING ERRCODE = '23514', CONSTRAINT = 'invitation_request_open';
  END IF;
  IF p_contractor IS NOT DISTINCT FROM me THEN
    RAISE EXCEPTION 'a customer does not invite themself' USING ERRCODE = '23514', CONSTRAINT = 'invitation_not_self';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN
    RAISE EXCEPTION 'no such contractor' USING ERRCODE = '23503', CONSTRAINT = 'invitation_contractor_shown';
  END IF;
  -- 0526 (K10): THE CONTRACTOR'S ACCOUNT FOR SHARE FIRST, before the pair's lock, the project's and the quote's (the house order: account, project, quote). `trg_blocks_tell` takes both accounts of the pair FOR NO KEY UPDATE before
  -- it writes, which conflicts with this: an invitation that is in flight is waited for by the block, and one started while a block is in flight waits for it and reads it committed, below. After `invitation_contractor_shown`, so
  -- a stranger or an unknown id is answered without a lock on anybody's account.
  PERFORM 1 FROM accounts WHERE id = p_contractor FOR SHARE;
  -- 0526 (the review's K10-1): THE DIRECTORY AGAIN, once the account is held. The check above is read before any lock, so an invitation that arrived while the contractor's deletion or suspension was still open passed it, waited here,
  -- and would invite an account that had left or been suspended by the time it was let through. The house's rule (0440, 0444) is «the account row FOR SHARE before the person is read as live»: held, the account is as its last
  -- writer left it. The same constraint and answer as the first check, which stays where it is so that a stranger or an unknown id is still answered without a lock on anybody's account.
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN
    RAISE EXCEPTION 'no such contractor' USING ERRCODE = '23503', CONSTRAINT = 'invitation_contractor_shown';
  END IF;
  -- 0526: A BLOCK BETWEEN THE TWO TAKES NO INVITATION, in either direction, each its own name for the sheet to say: the customer blocked him (`invitation_blocked`), he blocked the customer (`invitation_blocked_them`). A pair that
  -- blocks each other is told the first. Never `quote_blocked`: that is the contractor's sentence (S21), which the customer would read here. Nothing is metered, written or told for either.
  IF EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = me AND b.blocked_id = p_contractor) THEN
    RAISE EXCEPTION 'you blocked this contractor, and do not invite a contractor you blocked'
      USING ERRCODE = '23514', CONSTRAINT = 'invitation_blocked';
  END IF;
  IF EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = p_contractor AND b.blocked_id = me) THEN
    RAISE EXCEPTION 'this contractor blocked you, and is not invited'
      USING ERRCODE = '23514', CONSTRAINT = 'invitation_blocked_them';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('request_invite ' || p_request::text || ' ' || p_contractor::text, 0));
  -- 0510 (6): the project as it stands once locked (above: the project, then the quote).
  SELECT * INTO r FROM requests WHERE id = p_request FOR KEY SHARE;
  IF r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'no such project of yours' USING ERRCODE = '23503', CONSTRAINT = 'invitation_request_yours';
  END IF;
  IF r.status IS DISTINCT FROM 'open' OR r.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'only an open project takes an invitation' USING ERRCODE = '23514', CONSTRAINT = 'invitation_request_open';
  END IF;
  -- 0510 (6): THE CONTRACTOR'S QUOTE ON THIS PROJECT IS CLOSED, so they are not invited to it again (the owner, 23 Nov 2026:
  -- «the user cna't reinvite»). No quote: q_status is NULL, and NULL IN (...) is not true.
  SELECT a.status, a.closed_by_block_at IS NOT NULL INTO q_status, q_blocked
    FROM applications a WHERE a.request_id = p_request AND a.contractor_id = p_contractor FOR SHARE;
  IF q_status IN ('rejected', 'withdrawn') THEN
    IF q_status = 'withdrawn' THEN
      RAISE EXCEPTION 'this contractor withdrew their quote on this project, and is not invited to it again'
        USING ERRCODE = '23514', CONSTRAINT = 'invitation_quote_withdrawn';
    END IF;
    -- 0526: the offer a BLOCK ended is `rejected` too, and has its own name, asked first: it stays closed when the block is lifted, which a refusal of the pair would not (S9).
    IF q_blocked IS TRUE THEN
      RAISE EXCEPTION 'this contractor''s quote on this project was ended by a block, and they are not invited to it again'
        USING ERRCODE = '23514', CONSTRAINT = 'invitation_quote_blocked';
    END IF;
    RAISE EXCEPTION 'this contractor''s quote on this project was refused, and they are not invited to it again'
      USING ERRCODE = '23514', CONSTRAINT = 'invitation_quote_refused';
  END IF;
  -- Invited already: false, and nothing spent.
  IF EXISTS (SELECT 1 FROM request_invitations i WHERE i.request_id = p_request AND i.contractor_id = p_contractor) THEN
    RETURN false;
  END IF;
  IF NOT rate_limit_take('invitation', me::text, 10, interval '1 hour', 30) THEN
    RAISE EXCEPTION 'too many invitations' USING ERRCODE = '54000', CONSTRAINT = 'invitation_metered';
  END IF;
  -- The pair's lock above makes a second ask wait and then answer false at the check; the key refuses a duplicate outright
  -- rather than passing over it, should anything ever write the table but this door.
  INSERT INTO request_invitations (request_id, contractor_id) VALUES (p_request, p_contractor);
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME, the project's stored `poster_first_name` through
  -- notice_first_name («العميل» when there is none to publish). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «دعاك X» is wrong for a woman's name.
  my_name := notice_first_name(r.poster_first_name);
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  summary := app_trim(r.details);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'serviceRequested', 'دعوة لتقديم عرض',
          'دعوة من ' || my_name || ' لتقديم عرض على مشروع'
            || CASE WHEN nullif(app_trim(place), '') IS NULL THEN '' ELSE ' في ' || app_trim(place) END
            || ': ' || notice_cut(summary, 50),
          'request', p_request, me, false);
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION request_invite(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_invite(uuid, uuid) TO mokawlon_app;
