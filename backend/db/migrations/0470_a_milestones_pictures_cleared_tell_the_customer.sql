-- 0470: a milestone's pictures cleared tell the customer (the owner, 16 Nov 2026, first-hand: «tell eveyone about everything
-- yes», then «tell everyone about evevrything»; server-actions.md 3a-5). plan_stage_photos_set told the customer of new
-- proof only, and a save that left none (0376's «not proof added») told nobody, so proof could vanish unseen. 0454's
-- statement with a count of what the milestone held before the save and one ELSIF; grants restated.

CREATE OR REPLACE FUNCTION public.plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); s plan_stages%ROWTYPE; role_ party_role;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  had_ int;    -- 0470: how many pictures the milestone held before this save (an old one may have no upload)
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
  IF (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' AND NOT s.after_handover THEN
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
  had_ := (SELECT count(*) FROM plan_stage_photos i WHERE i.stage_id = p_stage);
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
           (SELECT 'أضاف المقاول صورًا لمرحلة "' || notice_cut(s.title, 40) || '".' AS body) t
     WHERE r.id = s.plan_id AND r.customer_id <> me
       AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = r.customer_id AND n.actor_id = me AND n.title = 'صور جديدة لمرحلة في مشروعك'
                        AND n.body = t.body AND n.target_id = s.plan_id AND n.created_at > now() - interval '15 minutes');
  ELSIF had_ > 0 THEN
    -- 0470: a save that leaves none, where there were pictures, takes the proof away, and that is news too (the owner,
    -- 16 Nov 2026: «tell everyone about everything»). Once per save that empties it; an empty save of an empty
    -- milestone is still nothing.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT r.customer_id, 'serviceRequested', 'حُذفت صور مرحلة في مشروعك',
           'حذف المقاول صور مرحلة "' || notice_cut(s.title, 40) || '".', 'request', s.plan_id, me, false
      FROM requests r
     WHERE r.id = s.plan_id AND r.customer_id <> me;
  END IF;
END $function$;

REVOKE ALL ON FUNCTION plan_stage_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_photos_set(uuid, uuid[]) TO mokawlon_app;
