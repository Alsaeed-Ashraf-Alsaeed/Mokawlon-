-- منصة مقاولون — NOTIFY-ALL, batch B: the other side of a quote or a payment schedule is told what changed.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 6 Nov, first-hand: every action tells "everyone it affects", never the one who did it. These three
-- reached the other party in silence:
--   B1 a contractor re-files a quote (its terms, or its milestones, or a rejected or withdrawn one put back) → the
--      customer: «تم تحديث عرض سعر على مشروعك», «حدّث {contractor} عرضه على مشروعك.» — one save is the quote and its
--      milestones together (core's fileQuote), so it is told once per save, by `quote_refiled_tells_customer`,
--      which core calls where it calls 0307's `quote_filed_tells_customer` for a new one; and once a quarter hour
--      per quote, so three saves in a minute are one notice. Before this a re-file told nobody, as the phone's did.
--   (B2, the customer opening a schedule, is NOT here: the clients open one only inside the first draft's save
--   (core's savePlan, E2: plan_open, then plan_save_structure, one transaction), and that save already tells the
--   contractor «خطة دفعات جديدة» (0267). A second notice for the same tap would be the same news twice.)
--   B3 the customer closes it → the contractor: «أُغلق جدول الدفعات».
--   B4 the contractor sets a milestone's pictures (any left) → the customer: «صور جديدة لمرحلة في مشروعك».
-- Each is the actor's (`actor_id`, `by_system` false, so the push meter and a block apply as to the plan's other
-- notices), targets the project — which `request_shown` serves to anyone while it is open, in progress, closed or
-- completed, so the hired contractor's tap opens it (phone's N2) — and B3 and B4 are `serviceRequested`, the type of
-- the schedule's other notices (plan_save_structure, plan_stage_move); B1 is `applicationUpdate`, the quote's.
-- The two plan doors are restated from their definitions as they stand, each with its one grant.

-- Up Migration

CREATE FUNCTION quote_refiled_tells_customer(p_application uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote' USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  -- ONE ANSWER for not-yours and not-there (0257).
  IF NOT FOUND OR (NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  -- Only a quote that stands is announced as changed: core calls this right after a re-file left it undecided.
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote is announced as changed' USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT r.customer_id, 'applicationUpdate', 'تم تحديث عرض سعر على مشروعك', 'حدّث ' || my_name || ' عرضه على مشروعك.',
         'request', a.request_id, me, false
    FROM requests r
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = r.customer_id AND n.actor_id = me AND n.title = 'تم تحديث عرض سعر على مشروعك'
                        AND n.target_id = a.request_id AND n.created_at > now() - interval '15 minutes');
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
COMMENT ON FUNCTION quote_refiled_tells_customer(uuid) IS
  'NOTIFY-ALL B1 (0376): a re-filed quote tells its customer, once a quarter hour per quote; called by core''s fileQuote.';
REVOKE ALL ON FUNCTION quote_refiled_tells_customer(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_refiled_tells_customer(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION plan_close(p_plan uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p project_plans%ROWTYPE; role_ party_role := plan_role_of(p_plan);
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'closing needs a schedule' USING ERRCODE = '22023', CONSTRAINT = 'plan_required';
  END IF;
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF NOT app_is_etl() AND role_ IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'a schedule is closed by the customer who opened it'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_customer';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF p.accepted_total IS NOT NULL THEN
    RAISE EXCEPTION 'the contractor has accepted this schedule, so closing it is theirs to agree to as well'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_accepted';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
    RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'stage_started';
  END IF;
  DELETE FROM project_plans WHERE request_id = p_plan;
  -- NOTIFY-ALL B3 (0376): the contractor is told the customer closed the schedule.
  IF NOT app_is_etl() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (p.contractor_id, 'serviceRequested', 'أُغلق جدول الدفعات', 'أغلق العميل جدول الدفعات.',
            'request', p_plan, app_account_id(), false);
  END IF;
END $function$;
REVOKE ALL ON FUNCTION plan_close(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); s plan_stages%ROWTYPE; role_ party_role;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_stage IS NULL OR p_uploads IS NULL THEN
    RAISE EXCEPTION 'a milestone and a list of pictures are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  IF cardinality(p_uploads) > 6 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The milestone, and the caller's role on its plan. Not a party, or no such milestone: ONE
  -- answer, so this cannot be asked whose a milestone is.
  SELECT * INTO s FROM plan_stages WHERE id = p_stage FOR UPDATE;
  IF FOUND THEN role_ := plan_role_of(s.plan_id); END IF;
  IF role_ IS NULL THEN outcome := 'unknown'; RETURN; END IF;
  -- Evidence is the contractor's claim (0060, `attachStagePhotos`): a customer who could write
  -- it could manufacture proof of work they then approved.
  IF role_ <> 'contractor' THEN outcome := 'not_the_contractor'; RETURN; END IF;
  -- A finished project's schedule is a record (0060, owner decision U).
  IF (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' THEN
    outcome := 'finished'; RETURN;
  END IF;
  -- So is a milestone the customer approved or paid on (0314): the photographs they accepted it on
  -- are what a dispute about it will look at, and the contractor can no longer replace or remove them.
  IF s.status IN ('approved', 'paid') THEN outcome := 'evidence_frozen'; RETURN; END IF;
  IF cardinality(p_uploads) <> cardinality(ARRAY(SELECT DISTINCT unnest(p_uploads))) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every picture checked BEFORE anything is written: mine, evidence, completed, not let go.
  IF EXISTS (
    SELECT 1 FROM unnest(p_uploads) AS want(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want.id AND u.account_id = me AND u.kind = 'stage_evidence'
          AND u.completed_at IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM plan_stage_photos i WHERE i.stage_id = p_stage AND i.upload_id IS NOT NULL);
  DELETE FROM plan_stage_photos WHERE stage_id = p_stage;
  -- `url` carries the object KEY: a private object has no address until the API signs one.
  INSERT INTO plan_stage_photos (stage_id, ordinal, url, upload_id, added_by)
  SELECT p_stage, w.n::smallint, u.object_key, u.id, me
    FROM unnest(p_uploads) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  outcome := 'set';
  -- NOTIFY-ALL B4 (0376): the customer is told of new proof on a milestone — once a quarter hour per milestone (its
  -- title is in the body), so a contractor arranging six pictures in six saves is one notice, and a second milestone's
  -- pictures are their own. A save that leaves none is not proof added. (`photos` is this door's own count, set just
  -- above; NULL would be no pictures.)
  IF photos IS NOT NULL AND photos > 0 THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT r.customer_id, 'serviceRequested', 'صور جديدة لمرحلة في مشروعك', t.body, 'request', s.plan_id, me, false
      FROM requests r,
           (SELECT 'أضاف المقاول صورًا لمرحلة "' || CASE WHEN length(s.title) > 40 THEN left(s.title, 40) || '...' ELSE s.title END || '".' AS body) t
     WHERE r.id = s.plan_id AND r.customer_id <> me
       AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = r.customer_id AND n.actor_id = me AND n.title = 'صور جديدة لمرحلة في مشروعك'
                        AND n.body = t.body AND n.target_id = s.plan_id AND n.created_at > now() - interval '15 minutes');
  END IF;
END $function$;
REVOKE ALL ON FUNCTION plan_stage_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_photos_set(uuid, uuid[]) TO mokawlon_app;
