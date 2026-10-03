-- 0314 — a milestone's evidence is the record once the customer approves it (rev, E-3b-2 MEDIUM).
--
-- E5 (`plan_stage_photos_set`, 0268 and 0304) replaces a milestone's photographs with the set it
-- is given. It checked the party, the contractor, a finished project, duplicates and the uploads,
-- and never the milestone's own status. So the contractor could replace a milestone's evidence, or
-- empty it, after the customer had approved the work and paid on it. Measured by the reviewer
-- through the API: on a PAID milestone `{uploadIds:[u3]}` answered 200 {photos:1} and `[]` answered
-- 200 {photos:0}, and the uploads it dropped were let go and deleted an hour later. In a dispute
-- about a paid milestone, the customer's evidence could simply disappear.
--
-- It also made a sentence false. 0060 says "Evidence for a payment milestone is a record too … the
-- photos go in through `plan_stage_move` … EVIDENCE IS ATTACHED THROUGH THE MOVE." On the API the
-- move takes no photographs (0268); E5 is the door. This migration makes the claim true where it
-- matters: once a milestone is `approved` or `paid`, E5 refuses (`evidence_frozen`), and its rows
-- and their holds stay as they were. While it is `pending`, `inProgress` or `submitted`, the set
-- can still be replaced, so a resubmission after a send-back replaces it, as the app does (E5, then
-- the move). An empty set stays allowed there; the app never sends one.
--
-- Firestore's `attachStagePhotos` has no status check either. This carries production's behaviour
-- forward with the record closed, and the live app is not changed (new version only).
--
-- GRANTS: the event trigger `mokawlon_functions_not_public` takes a DEFINER's EXECUTE from
-- mokawlon_app and mokawlon_worker on every CREATE OR REPLACE, so the grants 0304 gave are restated
-- here exactly: the app only.

CREATE OR REPLACE FUNCTION plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
END $$;

COMMENT ON FUNCTION plan_stage_photos_set(uuid, uuid[]) IS
  'E5: the contractor sets a milestone''s evidence, the whole set, from their own completed stage_evidence uploads (0268, 0304). Refused once the milestone is approved or paid (evidence_frozen, 0314): the photographs the customer accepted it on are the record. This, not plan_stage_move, is the door evidence comes through on the API.';
REVOKE ALL ON FUNCTION plan_stage_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_photos_set(uuid, uuid[]) TO mokawlon_app;
