-- Up Migration
-- منصة مقاولون — 0548 (pathwalk, L7): a complaint withdrawn while it waits for the complainant banks its open pause, as a decision does.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- `complaint_withdraw` (0527) stamped `c.closed_at` and then measured the case with `complaint_processing(c, v_now)`, which counts
-- an open pause only while the case is open (0328). A case withdrawn while it waited on the complainant («بانتظار إيضاح منك»,
-- `awaitingComplainant`, `sla_paused_since` set) therefore stored a processing time that included the whole wait, and `sla_paused` never took the
-- last pause. `complaint_decide` closing the same case from the same state banks the pause first (0527), so the two doors disagreed
-- on one timeline. The complainant reads that label as «مدة المعالجة», and the moderators' queue as the case's elapsed time. 0527's
-- own header named it: «it clears the pause without banking it».
--
-- ## What changes
--
-- `complaint_withdraw` is 0527's text with two counted changes: the pause is banked into the row in hand before the closure is
-- stamped and the clock read, and the UPDATE writes the banked `sla_paused`. `v_now` is read after the case's lock (0527), so the
-- interval is never negative. Everything else in the body is 0527's, character for character (the test applies the changes to
-- 0527's text and compares). The grants are restated: a replaced definer loses them to the event trigger
-- `mokawlon_functions_not_public`.
--
-- Cases already withdrawn keep the numbers they were stored with: they are history, and nothing is rewritten (mark only, the
-- owner, 17 Sep). No app or site change: both read the stored label and minutes.

CREATE OR REPLACE FUNCTION public.complaint_withdraw(p_case text, p_phone text, p_reason text DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz; v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  -- 0527: the clock is read after the case is locked, as complaint_decide reads it: the closure is stamped when the case is held.
  v_now := clock_timestamp();
  IF NOT (SELECT is_open FROM complaint_statuses WHERE status = c.status) THEN
    RAISE EXCEPTION 'this case is closed' USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;

  -- 0548: THE PAUSE THE CASE IS IN IS BANKED FIRST, as complaint_decide banks it when a case leaves `awaitingComplainant` and
  -- complaint_respond when the answer resumes it. The clock counts an open pause only while the case is open (0328), so with the
  -- closure stamped first the days spent waiting on the complainant were counted as processing, in the stored label and minutes.
  c.sla_paused := c.sla_paused + CASE WHEN c.sla_paused_since IS NOT NULL THEN v_now - c.sla_paused_since ELSE interval '0' END;
  c.sla_paused_since := NULL;
  c.closed_at := v_now;
  clock := complaint_processing(c, v_now);
  UPDATE complaints SET
    status = 'withdrawn', closed_at = v_now, sla_paused = c.sla_paused, sla_paused_since = NULL,
    processing_minutes = round(extract(epoch FROM clock.elapsed) / 60)::int,
    processing_label = clock.label,
    met_sla = NULL
  WHERE id = c.id;

  PERFORM complaint_stage(c.id, 'withdrawn', 'none', 'complainant',
                          coalesce(nullif(btrim(coalesce(p_reason, '')), ''),
                                   'سحب مقدم الشكوى شكواه.'), true);
  RETURN true;
END $function$;

REVOKE ALL ON FUNCTION complaint_withdraw(text, text, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_withdraw(text, text, text) TO mokawlon_app;
