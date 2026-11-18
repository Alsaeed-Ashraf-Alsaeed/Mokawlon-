-- منصة مقاولون — a project a moderator refused, edited by its customer, goes back to the moderators' queue.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Found by the 18 Nov audit of the project journey (lane 1, F1; the owner, first-hand: «check everything end to end … we want
-- this to be perfect»). A refused project told its customer «سبب الرفض: … — عدّل مشروعك وأعد إرساله» and offered «تعديل وإعادة
-- الإرسال» (the app's «مشاريعي»), and the refusal's notice says «يمكنك تعديله وإعادة إرساله» (0466). Neither was true: D4 never
-- moves a project's status — on purpose for a project on the board, which contractors have quoted on and an edit must not pull
-- off it (core's editRequest, Firebase's `ownerReviewOk`) — and the moderators' queue reads `pending` only (core's
-- requestQueue). So the edited project stayed `rejected`, out of every moderator's sight, and the same similar text posted again
-- within a day is a `duplicate_request`: the customer's only way out was to delete it and post it again.
--
-- request_resubmit(project), a definer, the customer's alone, called by core's editRequest in the edit's own transaction:
--   * Not signed in: 42501, before the project is read.
--   * A project of the caller's, not deleted, that a moderator refused (`rejected`) goes back to `pending`: answers 'pending'.
--     Anything else is left as it is and answers its state: one of the board's states (an edit keeps them, as before), still
--     pending, or another account's / not there / deleted, which answers NULL — one answer for all three, as 0256's.
--   * Nothing else moves. The refusal's note stays: the moderators' card shows it as the previous refusal (requestQueue's
--     `reviewNote`), and the customer's card shows a pending project's waiting line, not the note. reviewed_at and reviewed_by
--     stay as the record of the last decision; the next one rewrites them (request_review).
--   * The moderators are told by 0373's doorbell, `requests_tell_moderators_again`, which rings on any move to `pending` (once
--     per moderator per quarter hour). The customer is not told: they are the one who sent it.
--   * No meter of its own: it moves only a refused project, and only a moderator's refusal makes one; D4's own meter bounds the
--     edits.
--
-- Read cost: the row by its key, the one D4's UPDATE has just locked in this transaction.

-- Up Migration

CREATE FUNCTION request_resubmit(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); r requests%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- The project first and locked, as every door on it takes it (0223); NO KEY UPDATE, so a foreign-key check from anything
  -- inserted beside it never waits.
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND OR r.customer_id IS DISTINCT FROM me THEN RETURN NULL; END IF;
  IF r.status <> 'rejected' THEN RETURN r.status::text; END IF;
  UPDATE requests SET status = 'pending' WHERE id = p_id;
  RETURN 'pending';
END $$;
COMMENT ON FUNCTION request_resubmit(uuid) IS
  'A refused project its customer edited goes back to the moderators'' queue (0486): rejected -> pending, nothing else moved; '
  'answers the state it leaves, NULL for a project that is not the caller''s. Called by core''s editRequest in the edit''s '
  'transaction; 0373''s doorbell tells the moderators.';
REVOKE ALL ON FUNCTION request_resubmit(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_resubmit(uuid) TO mokawlon_app;
