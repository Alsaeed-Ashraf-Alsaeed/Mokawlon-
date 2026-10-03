-- 0315 — a takedown is undone whole, and outlives the moderator who made it (S-2: rev, S-1; and the
-- restore, found building it on 3 October).
--
-- THREE WRITERS MEET TWO CHECKS. `reviews_check3` is `(deleted_at IS NULL) = (deleted_by IS NULL)`;
-- `engagements_check2` is `cancelled_at IS NULL OR cancelled_by IS NOT NULL`.
--  - O3's RESTORE (`report_restore`, 0288) clears a review's `deleted_at` and leaves `deleted_by`, so
--    reviews_check3 refuses it (23514) and the API answers 500, the review still down. Built
--    through the API in reviews.db's takedown fixture. reports.db restores only a photograph, which
--    has no actor column, so nothing had seen it — and docs/YOUR-STEPS.md's "a moderator's restore
--    brings the first back" was false until now.
--  - Each actor column is ON DELETE SET NULL (0070, 0050), and its CHECK refuses that NULL on the
--    rows the action touches: a review taken down; an engagement cancelled, which 0259 says a
--    moderator can do. So erasing the moderator who acted can never succeed. In one statement the
--    outcome turned on the order the rows were deleted in, and it once refused a push (S-1).
--
--  - A THIRD, found by the reviewer before this landed: `properties_check3`
--    (`status = 'pending' OR reviewed_by IS NOT NULL OR reviewed_at IS NOT NULL`) refuses erasing the
--    reviewer of a REJECTED property whose review time is not recorded. The ETL writes the two
--    independently (properties.mjs), so it can load exactly that row; built and rolled back by the
--    reviewer, the delete failed on properties_check3 in both arms.
--
-- So: the restore clears the actor with the hide column; each of the two CHECKs refuses only an actor
-- with no act; a trigger keeps what they also held, that a NEW takedown or cancellation names who
-- made it; and a property's reviewer is recorded with its review time
-- (`properties_reviewer_needs_a_review_time`), so erasing the reviewer always leaves the time — the
-- ETL records the posting time when a reviewer is named without one. The FK's later SET NULL is no
-- new act and passes; so does the ETL, whose legacy rows may carry an act whose actor never was.
-- Hard deletes of accounts happen only in tests and the ETL (accounts are soft-deleted, B6), so
-- nothing live erases an actor today.
--
-- NOT HERE: three TRIGGERS refuse an actor's erasure for anyone but the ETL — `deny_change` on
-- plan_stage_events.actor_id and complaint_timeline.by_id (append-only records), and complaints_guard
-- on complaints.against_id (owner decision F, deliberate). They are left as they are.
--
-- GRANTS: report_restore is a definer; the event trigger takes its EXECUTE on the replace, so 0288's
-- grants are restated exactly (the app only). The two trigger functions are invokers that only
-- triggers call.

CREATE OR REPLACE FUNCTION report_restore(p_report uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a takedown is restored by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND OR NOT r.took_down OR r.content_id IS NULL THEN
    RAISE EXCEPTION 'there is nothing hidden under this report to restore' USING ERRCODE = '23514', CONSTRAINT = 'restore_nothing';
  END IF;
  SELECT * INTO t FROM report_targets WHERE kind = r.kind;
  -- Only the hiding this report did. A timestamp that is no longer the one the
  -- takedown wrote means somebody else — very likely the owner — has acted
  -- since, and undoing that is not this function's business. The takedown is
  -- undone WHOLE: where it recorded who made it, that goes too (0315) — a review
  -- restored with its `deleted_by` still set broke reviews_check3, and the
  -- restore answered 500 with the review still down.
  EXECUTE format('UPDATE %I SET %I = %s%s WHERE id = $1 AND %I IS NOT DISTINCT FROM %s',
                 t.target_table,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'false' END,
                 CASE WHEN t.actor_column IS NOT NULL THEN format(', %I = NULL', t.actor_column) ELSE '' END,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL
                      THEN quote_literal(r.took_down_at) || '::timestamptz' ELSE 'true' END)
    USING r.content_id;
  UPDATE reports
     SET status = 'dismissed',
         resolution_note = coalesce(left(p_note, 300), 'أعيد المحتوى بعد المراجعة'),
         resolved_by = app_account_id(), resolved_at = now()
   WHERE id = p_report;
END $function$;

REVOKE ALL ON FUNCTION report_restore(uuid, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION report_restore(uuid, text) TO mokawlon_app;

-- The two CHECKs this replaces, asserted before they are dropped: a name a later migration had
-- reused would otherwise be dropped in their place.
DO $$ BEGIN
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'reviews'::regclass AND conname = 'reviews_check3')
     IS DISTINCT FROM 'CHECK (((deleted_at IS NULL) = (deleted_by IS NULL)))' THEN
    RAISE EXCEPTION 'reviews_check3 is not the takedown check 0315 replaces';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'engagements'::regclass AND conname = 'engagements_check2')
     IS DISTINCT FROM 'CHECK (((cancelled_at IS NULL) OR (cancelled_by IS NOT NULL)))' THEN
    RAISE EXCEPTION 'engagements_check2 is not the cancellation check 0315 replaces';
  END IF;
END $$;

ALTER TABLE reviews DROP CONSTRAINT reviews_check3;
ALTER TABLE reviews ADD CONSTRAINT reviews_takedown_actor_needs_a_takedown CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL);
ALTER TABLE engagements DROP CONSTRAINT engagements_check2;
ALTER TABLE engagements ADD CONSTRAINT engagements_canceller_needs_a_cancellation CHECK (cancelled_by IS NULL OR cancelled_at IS NOT NULL);
-- A reviewer is recorded with the time of the review, so `properties_check3` survives the reviewer's
-- erasure: what was reviewed still says when. `property_review` writes both together; the ETL, now
-- too.
ALTER TABLE properties ADD CONSTRAINT properties_reviewer_needs_a_review_time CHECK (reviewed_by IS NULL OR reviewed_at IS NOT NULL);

-- A new takedown names its moderator.
CREATE FUNCTION a_takedown_names_its_actor() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.deleted_at IS NOT NULL AND NEW.deleted_by IS NULL
     AND (TG_OP = 'INSERT' OR OLD.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'a takedown names the moderator who made it' USING ERRCODE = '23514', CONSTRAINT = 'takedown_names_its_actor';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION a_takedown_names_its_actor() IS
  'A NEW takedown of a review names who made it (0315). What the old reviews_check3 also held, kept where a CHECK cannot tell a new act from the FK erasing an actor later.';
CREATE TRIGGER reviews_takedown_names_its_actor BEFORE INSERT OR UPDATE OF deleted_at ON reviews
  FOR EACH ROW EXECUTE FUNCTION a_takedown_names_its_actor();

-- A new cancellation names who cancelled.
CREATE FUNCTION a_cancellation_names_its_actor() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.cancelled_at IS NOT NULL AND NEW.cancelled_by IS NULL
     AND (TG_OP = 'INSERT' OR OLD.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'a cancellation names who cancelled' USING ERRCODE = '23514', CONSTRAINT = 'cancellation_names_its_actor';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION a_cancellation_names_its_actor() IS
  'A NEW cancellation of an engagement names who cancelled (0315). What the old engagements_check2 held, kept where a CHECK cannot tell a new act from the FK erasing an actor later.';
CREATE TRIGGER engagements_cancellation_names_its_actor BEFORE INSERT OR UPDATE OF cancelled_at ON engagements
  FOR EACH ROW EXECUTE FUNCTION a_cancellation_names_its_actor();
