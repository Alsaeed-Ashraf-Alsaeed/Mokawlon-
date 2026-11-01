-- منصة مقاولون — a moderator's verdict on a verification request tells the contractor (R22-V-1).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE DEFECT. Both front ends promise the contractor a notice of the verdict: the form says «…وسيصلك إشعار
-- بالنتيجة» and the pending card «سنخطرك فور صدور القرار». Firebase keeps the promise (`onVerificationRequestDecided`,
-- backend/functions/index.js). `verification_decide` (0110, re-made by 0284) told nobody, so on the new backend the
-- contractor's inbox stayed silent through a rejection and an approval (rev22, measured on Mokawlon_Phone: the only row
-- was the sign-up welcome). Its siblings already tell the subject of a decision: 0243 the seller, 0249 the owner, 0253
-- the publisher.
--
-- THE NOTICE IS FIREBASE'S, field for field, so nothing here is a new decision:
--   - type `system`, target `worker` on the contractor's own account (Firebase: targetType 'worker', targetId the phone);
--   - title «تم توثيق حسابك» / «لم يتم قبول طلب التوثيق»;
--   - body the note the request now holds, which is the moderator's note, or 0110's default for the verdict when
--     the note is blank («تم توثيق حسابك بعد المراجعة» / «لم يتم قبول طلب التوثيق بعد المراجعة»): Firebase's
--     `body: note`, the same text the request carries;
--   - by the system, so the per-actor ceiling does not meter it (0228), and its push is queued as every notice's is
--     (Firebase: through the inbox, so `onNotificationCreated` pushes it);
--   - NO ACTOR. Firebase's row names none, and here an actor would be read twice: the inbox leaves out a row whose
--     actor the reader has blocked (core's K1), so a contractor who blocked a moderator's account would never learn
--     the verdict, and the moderator who judged them is not the contractor's to know.
--   - ONCE PER DECISION. Firebase skips a write whose status and moderator are both unchanged; so does this. A
--     moderator who changes their mind tells the contractor again, and so does another moderator's verdict. A
--     resubmission clears `decided_by` (0110's trigger), so the next verdict always tells.
--
-- A moderator deciding their own request cannot happen: `accounts_related` is true of an account and itself, so the
-- door refuses it as `verification_routed` before anything is written.
--
-- The body is otherwise 0284's to the character. The signature and return type are unchanged, but replacing a definer
-- is not keeping its grants: bootstrap.sql's event trigger (mokawlon_functions_not_public) revokes a replaced
-- definer from the app and the worker, so 0284's grant is restated below. Measured: without it, every P5 verdict
-- would have answered 42501.

-- Up Migration

CREATE OR REPLACE FUNCTION verification_decide(p_account uuid, p_submissions integer, p_status verification_status, p_note text DEFAULT NULL::text)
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
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- The only door of the four with ONE party: the account being judged is named
  -- in the argument, so there is no second interest to forget.
  IF accounts_related(app_account_id(), p_account) THEN
    RAISE EXCEPTION 'this request is routed to a moderator without a connection to it' USING ERRCODE = '42501', CONSTRAINT = 'verification_routed';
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
    VALUES (p_account, 'system',
            CASE WHEN p_status = 'verified' THEN 'تم توثيق حسابك' ELSE 'لم يتم قبول طلب التوثيق' END,
            note_, 'worker', p_account, true);
  END IF;
END $function$;

-- Restated, because replacing a definer revoked them (bootstrap.sql's event trigger) — 0284's, as it wrote them.
REVOKE ALL ON FUNCTION verification_decide(uuid, integer, verification_status, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_decide(uuid, integer, verification_status, text) TO mokawlon_app;
