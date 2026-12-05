-- Up Migration
-- منصة مقاولون — 0535 (pathwalk, pwR5-Q3a): ONE helper, `moderation_state_holds`, that says whether a queue item still holds the state the moderator SAW when he pressed. It is how a late press on an item a colleague already decided is refused before any door writes. It WRITES NOTHING.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 28 Nov 2026, first-hand, option (a): no notice to the other moderators; a press on an item already decided is refused by the server (409 `conflict`, reason `state_changed`), nothing is written and nobody is told.
-- The plan: .git/mokawlon-2a/pathwalk/plan-r5/Q3-stale-queues.md §5 (Option A, Server), as the Opus review corrected it (review-q3/REVIEW.md SF-1, SF-2, SF-7, N-1, N-2).
--
-- WHY. Six of the seven decision doors re-decide an item without looking at what it held (`listing_review`, `property_review`, `ad_review`, `request_review`, `report_resolve`, and `complaint_decide` on an open case; `verification_decide` re-decides
-- unless the submission was replaced): a colleague's stale press overwrites the first decision and the owner of the item is told twice, in opposite words. The press now says what the moderator SAW (`seenStatus`), and core asks this function
-- first, INSIDE the door's own savepoint and in the same transaction:
--   'holds'   the item still holds what he saw (or he did not say, `p_seen` NULL: an older build, the paused site; the door runs exactly as it did): go on to the door.
--   'changed' it moved since he looked: core answers 409 `state_changed`; the door never runs, so nothing is written and nobody is told.
--   'same'    it moved, and it now holds EXACTLY what he is asking for AND HE is the one who decided it (`reviewed_by` / `resolved_by` / `decided_by`; a complaint's last public stage): the press he made landed and its answer was lost on a slow
--             link (the app's client gives up at 20 s, the server does not roll back). Core answers the door's normal success without calling the door: no write, no notice. A COLLEAGUE's equal decision is `changed`: someone else decided.
--   NULL      no such row (a withdrawn item, a missing report): core goes on to the door, which answers its own `unknown` / 404 exactly as it does today.
-- An unknown or NULL kind, or a NULL key, RAISES (22023, constraint `moderation_kind`): a typo in one core call must not switch one queue's guard off (NULL would read as «no row, go on to the door»).
--
-- THE LOCK IS THE POINT. The row is read FOR UPDATE, the very row the door locks first (listing_review, property_review, ad_review, request_review, report_resolve, complaint_decide by case number, verification_decide by account), so no door's lock order
-- inverts and the door's own FOR UPDATE finds it already held by this transaction: the check and the write are ONE step. A late press waits here for the colleague's commit, reads his status (READ COMMITTED re-reads the row) and is refused. Without the lock
-- it would pass the check at once and wait at the door instead, and overwrite (the Opus review's race probe, mutant M3).
--
-- THE COMPLAINT, in this order (review N-1): a CLOSED case passes through as 'holds' so the door's own `case_closed` (and its quiet no-op for the same decision twice) keep their priority and their sentence; an OPEN case that moved answers
-- 'changed' BEFORE `complaint_routed`, so a tied moderator on a stale row now meets `state_changed` first, and the register read again shows the tie.
--
-- A PROJECT is compared on any live row, not only the three states its door admits: a project that moved on to `inProgress` or `closed` answers 'changed' (409 `state_changed`), where a press with no `seenStatus` still meets the door's 404 `request_reviewable`.
-- A project a MODERATOR CANCELLED (0533, MC-S2: status `closed`, `cancelled_at`, the mark `cancelled_by_moderator_at`, and `deleted_at` set by the cancel itself) is a row here too, and answers 'changed': the colleague who cancelled it acted, so a press that saw it
-- `pending` or `open` is `state_changed`, never the door's 404. A project its CUSTOMER withdrew (`deleted_at` and no mark) stays «no row». No queue tab lists a cancelled project (every tab reads `deleted_at IS NULL`), so no caller can have SEEN that state and
-- the route's `seenStatus` set needs no value for it. ONE exception, the same rule as every other kind (the lead, 5 Dec 2026): the moderator who made the cancel THROUGH THE REQUEST DOOR and sends that refusal again gets 'same' (his press landed, its answer was lost):
-- the mark is set, `reviewed_by` is he, `reviewed_at` equals the mark (the door writes both from one now()), and he asks for the refusal. The report door's takedown never writes `reviewed_at`, so the key cannot be made true by it, even for the moderator who
-- approved the project or resolved the report; the only writer of the mark is `project_cancel_by_moderator`, called by the request door and by the report door (the loader has no source for it).
--
-- NOTHING ELSE CHANGES: no table, no index (every probe is by primary key, the complaint's by its unique case number), no door is restated, so no door loses a grant. This function is new, so both grant lines are plain: the event trigger
-- `mokawlon_functions_not_public` strips EXECUTE only from a REPLACED definer. The app role is the only caller; the worker and the read-only login are not.

CREATE FUNCTION moderation_state_holds(p_kind text, p_key text, p_seen text, p_want text DEFAULT NULL, p_action text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid; s text; by_ uuid; cid uuid; cs complaint_status; act text; note_ text; open_ boolean; rev_at timestamptz; mark_ timestamptz;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a queue item''s state is asked by an elevated moderator'
      USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- A NULL kind or key, or a kind that is none of the seven, is a mistake in the caller and never «no row»: NULL here would read as «go on to the door» and switch the guard off for that queue.
  IF p_kind IS NULL OR p_key IS NULL OR p_kind NOT IN ('listing', 'property', 'ad', 'request', 'report', 'verification', 'complaint') THEN
    RAISE EXCEPTION 'the kind of a queue item is one of seven names, and the key is given'
      USING ERRCODE = '22023', CONSTRAINT = 'moderation_kind';
  END IF;
  -- Not asked (an older build, the paused site): the door runs as it did. No lock is taken for a press that did not say what it saw.
  IF p_seen IS NULL THEN RETURN 'holds'; END IF;

  me := app_account_id();
  -- `deleted_at IS NULL` is each door's own predicate (the queue's): a withdrawn item is «no row» here and the door answers its 404.
  -- The one exception is a project a moderator cancelled (MC-S2): the cancel hides it by `deleted_at`, and it is still what a colleague just did.
  CASE p_kind
    WHEN 'listing' THEN
      SELECT status::text, reviewed_by INTO s, by_ FROM listings WHERE id = p_key::uuid AND deleted_at IS NULL FOR UPDATE;
    WHEN 'property' THEN
      SELECT status::text, reviewed_by INTO s, by_ FROM properties WHERE id = p_key::uuid AND deleted_at IS NULL FOR UPDATE;
    WHEN 'ad' THEN
      SELECT status::text, reviewed_by INTO s, by_ FROM sponsored_ads WHERE id = p_key::uuid AND deleted_at IS NULL FOR UPDATE;
    WHEN 'request' THEN
      SELECT status::text, reviewed_by, reviewed_at, cancelled_by_moderator_at INTO s, by_, rev_at, mark_ FROM requests WHERE id = p_key::uuid AND (deleted_at IS NULL OR cancelled_by_moderator_at IS NOT NULL) FOR UPDATE;
    WHEN 'report' THEN
      SELECT status::text, resolved_by INTO s, by_ FROM reports WHERE id = p_key::uuid FOR UPDATE;
    WHEN 'verification' THEN
      SELECT status::text, decided_by INTO s, by_ FROM verification_requests WHERE account_id = p_key::uuid FOR UPDATE;
    WHEN 'complaint' THEN
      -- The case number as the door reads it (0352, 0527), the unique index. Trimmed by `app_trim` (the set the clients trim), not by the door's `btrim`: 0339 lists the functions that still trim by
      -- the space alone, and that list only shrinks. The route's pattern admits no blank at all, so the two read the same case.
      SELECT c.id, c.status, c.last_action::text, c.resolution_note INTO cid, cs, act, note_
        FROM complaints c WHERE c.case_number = upper(app_trim(p_key)) FOR UPDATE;
      IF FOUND THEN s := cs::text; END IF;
    ELSE
      RAISE EXCEPTION 'the kind of a queue item is one of seven names, and the key is given'
        USING ERRCODE = '22023', CONSTRAINT = 'moderation_kind';
  END CASE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF p_seen IS NOT NULL AND s = p_seen THEN RETURN 'holds'; END IF;

  -- A project a MODERATOR CANCELLED (only the request branch sets `mark_`). It is `closed`, so no decision of the door ever equals its status: the generic test below could never answer 'same' for it, and the refusal that made it would be
  -- refused as `changed` when its author sends it again. The request door's cancel writes `reviewed_by = me, reviewed_at = now()` in the very transaction in which `project_cancel_by_moderator` writes the mark from the same now() (0533),
  -- so the author of THAT cancel is the one for whom all three meet: the mark is set, `reviewed_by` is the caller and `reviewed_at` IS the mark, and the press is the refusal (the decision the door maps to the cancel). The report door's takedown
  -- cancels through the same function but never writes `reviewed_at` (nor `reviewed_by`: the report target has no actor column), so a project it cancelled carries the earlier approval's review time: the pair never meets, even for the
  -- moderator who approved it or resolved the report. Any other cancelled row is `changed`: a colleague's cancel, a takedown, or an approval pressed on what the caller cancelled. A NULL in any leg fails the test and falls through to `changed` (the schema audit asks that a parameter compared in a guard say what NULL means: `p_want IS NOT NULL`).
  IF mark_ IS NOT NULL THEN
    IF p_want IS NOT NULL AND p_want = 'rejected' AND by_ = me AND rev_at = mark_ THEN RETURN 'same'; END IF;
    RETURN 'changed';
  END IF;

  IF cid IS NOT NULL THEN
    -- A complaint (only its branch sets `cid`). A CLOSED case passes through whatever it was seen as: the door's `case_closed` and its quiet no-op for the same decision twice keep their order and their sentence (0352, 0527).
    SELECT is_open INTO open_ FROM complaint_statuses WHERE status = cs;
    IF open_ IS NOT TRUE THEN RETURN 'holds'; END IF;
    -- The decider of an open case is the one who wrote its latest public platform stage (the door's complaint_stage call): there is no decider column until a closure sets `resolved_by`.
    SELECT t.by_id INTO by_ FROM complaint_timeline t
     WHERE t.complaint_id = cid AND t.actor = 'platform' AND t.public AND t.by_id IS NOT NULL
     ORDER BY t.ordinal DESC LIMIT 1;
    -- 'same' is the door's own «the same decision twice» test (status, action and note), and the decider is the caller.
    IF p_want IS NOT NULL AND s = p_want AND p_action IS NOT NULL AND act = p_action
       AND coalesce(left(p_note, 1000), note_) = note_ AND by_ = me THEN
      RETURN 'same';
    END IF;
    RETURN 'changed';
  END IF;

  -- It moved. If it now holds exactly the decision asked for, and the caller made it, the press already landed.
  IF p_want IS NOT NULL AND s = p_want AND by_ = me THEN RETURN 'same'; END IF;
  RETURN 'changed';
END $$;
COMMENT ON FUNCTION moderation_state_holds(text, text, text, text, text, text) IS
  'pwR5-Q3a: does a queue item (listing, property, ad, request, report, verification by account, complaint by case number) still hold the state the moderator saw? Answers holds, changed, same (it holds what he asks for and HE decided it: a lost answer) or NULL (no row). Moderator-only. Reads the item FOR UPDATE, the row its door locks first, so the check and the door''s write are one step. Writes nothing. p_action and p_note are the complaint''s, and read only for it. An unknown or NULL kind, or a NULL key, raises 22023 (moderation_kind).';
REVOKE ALL ON FUNCTION moderation_state_holds(text, text, text, text, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION moderation_state_holds(text, text, text, text, text, text) TO mokawlon_app;
