-- Up Migration
-- منصة مقاولون — 0564 (pathwalk, Q3 review N-4): a badge already given is taken away only through its own door.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FAULT: since 0531 a badge that stands is taken away by `verification_remove`, which records the reason the person reads in
-- `account_moderation` and tells them «أُزيل توثيق حسابك». But `verification_decide` still accepted «rejected» on a request that is
-- VERIFIED. The app never sends that (it decides from «قيد المراجعة» only, and says what it saw: pwR5-Q3a's seenStatus, so a request a
-- colleague verified meanwhile is refused 409 state_changed before the door). A caller that says nothing of what it saw, the paused site
-- or an old build, pressing «رفض» on a request a colleague verified a minute earlier, took the badge away with no record of a removal
-- and a notice that reads as a refusal of a request («لم يتم قبول طلب التوثيق»).
--
-- WHAT MOVES: one refusal, after the submission check: «rejected» on a VERIFIED request raises `verification_verified`; the route
-- answers 409 conflict, reason `verified`. Everything else is 0524's body as the database holds it (read back with
-- pg_get_functiondef from a database migrated to 0563, 9 Dec): approve and refuse a pending or a refused request, a second «verified»,
-- the party rule, the notices. Grants restated as 0524 wrote them: replacing a definer takes EXECUTE from every role.

-- verification_decide: 0524's statement; «rejected» on a verified request is refused, the removal door is the only way to take a badge away
CREATE OR REPLACE FUNCTION public.verification_decide(p_account uuid, p_submissions integer, p_status verification_status, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE seen int; was verification_status; was_by uuid; note_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'the badge is given by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- A MODERATOR DECIDES ANY BADGE BUT HIS OWN (0524; the owner, 27 Nov 2026: «the moderator can verifiy any user», and, asked how far, «1-a»).
  -- Decision W's bar (`accounts_related`, 0407) is gone from this door: a tie of any kind, a report, a complaint, a rating, a job, a quote or a confirmed
  -- deal, no longer sends the request to another moderator, for approve, reject and revoke alike. The bar's first arm, the identity, went with it, so
  -- it is said here on its own: a moderator's OWN request is another moderator's, because he is a party to it. It stands before the verdict word and
  -- before the lookup, as the bar did. `IS NOT DISTINCT FROM`, because the caller is never NULL past the gate and a NULL account is therefore nobody's
  -- own: it falls through to `verification_missing` below (and `=` here would be the guard schema-audit refuses: a parameter compared without its NULL).
  IF p_account IS NOT DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a moderator does not decide the badge of his own account'
      USING ERRCODE = '42501', CONSTRAINT = 'verification_party';
  END IF;
  IF p_status NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'a verdict is one of two words' USING ERRCODE = '23514', CONSTRAINT = 'verdict_status';
  END IF;
  IF p_submissions IS NULL THEN
    RAISE EXCEPTION 'a verdict says which submission it read' USING ERRCODE = '22023', CONSTRAINT = 'verdict_submission';
  END IF;
  -- A VERDICT IS ON THE SUBMISSION THE MODERATOR OPENED. A moderator's screen
  -- stays open for minutes, and the click verified whatever the row held at
  -- that instant, a number swapped in after they looked included
  -- (`mokawlon-2f`). The queue shows `submissions`, and the verdict carries it
  -- back. A request that has moved on is refused, distinctly from one that does
  -- not exist, as `plan_accept` does. A moderator may still change their mind
  -- about the submission they looked at.
  SELECT r.submissions, r.status, r.decided_by INTO seen, was, was_by FROM verification_requests r
   WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no request to verify is open under that account' USING ERRCODE = '23503', CONSTRAINT = 'verification_missing';
  END IF;
  IF seen <> p_submissions THEN
    RAISE EXCEPTION 'the submission was replaced since the request was read; read it again'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_replaced';
  END IF;
  -- 0564 (Q3 review N-4): A BADGE THAT STANDS IS TAKEN AWAY THROUGH ITS OWN DOOR. `verification_remove` (0531) records the reason the person reads
  -- and tells them their badge was removed; «rejected» here on a VERIFIED request did neither. A second «verified» and a verdict on a pending
  -- or a refused request are as before.
  -- `IS NOT DISTINCT FROM`: a NULL verdict is not «rejected» (and schema-audit refuses a parameter compared without its NULL).
  IF was = 'verified' AND p_status IS NOT DISTINCT FROM 'rejected' THEN
    RAISE EXCEPTION 'the badge stands: it is taken away through its own door, which records why and tells the person'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_verified';
  END IF;
  note_ := left(coalesce(nullif(btrim(coalesce(p_note, '')), ''),
                         CASE WHEN p_status = 'verified'
                              THEN 'تم توثيق حسابك بعد المراجعة'
                              ELSE 'لم يتم قبول طلب التوثيق بعد المراجعة' END), 500);
  UPDATE verification_requests
     SET status = p_status,
         note = note_,
         decided_by = app_account_id(), decided_at = now()
   WHERE account_id = p_account;

  -- The contractor is told (0351): Firebase's notice, once per decision.
  IF was IS DISTINCT FROM p_status OR was_by IS DISTINCT FROM app_account_id() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    VALUES (p_account, 'moderation',
            CASE WHEN p_status = 'verified' THEN 'تم توثيق حسابك' ELSE 'لم يتم قبول طلب التوثيق' END,
            note_, 'worker', p_account, true);
  END IF;
END $function$;

REVOKE ALL ON FUNCTION verification_decide(uuid, integer, verification_status, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_decide(uuid, integer, verification_status, text) TO mokawlon_app;
