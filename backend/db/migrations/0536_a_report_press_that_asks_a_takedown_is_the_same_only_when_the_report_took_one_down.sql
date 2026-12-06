-- Up Migration
-- منصة مقاولون — 0536 (pathwalk, pwR5-Q3aN1): a REPORT press that asks a takedown is the same press again only when THAT decision hid the content (`took_down AND took_down_at = resolved_at`). `moderation_state_holds` is replaced; its signature, its lock and every other branch stay as 0535 has them.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FINDING (the Opus review of Q3-a, N-1; RAN: review-q3a-head/probe-sf1.out, `reportTakedownAfterOwnResolve`). 0535's `same` for a REPORT compared its status and its decider only. So: moderator A resolves report R WITHOUT a takedown, then presses «resolve»
-- again on the stale screen, now WITH `takedown: true` and `seenStatus: 'pending'`. The helper answered `same`, core skipped the door, the route answered 200 `tookDown: false`, nothing was written and the listing stayed live. The same press without
-- `seenStatus` takes it down. Latent: no client sends `takedown` on `/resolve` today (the app's report page says «No takedown is asked»; the paused site does not either).
--
-- THE RULE (the lead's, 6 Dec 2026). For a report, `same` also needs the takedown: when the press asks one (`p_action = 'takedown'`), `same` holds only if THIS decision hid the content: `took_down AND took_down_at = resolved_at` (FIX ROUND 1, below; the first cut read `took_down` alone). Otherwise the generic path answers `changed`
-- (409 `conflict`, reason `state_changed`). Not `holds`: a press on a state that moved is refused unless it already landed, which is Q3's rule for every queue, and the same moderator pressing a DIFFERENT decision on his own earlier one already answers `changed`.
-- The report's sentence is passive («بُتّ في هذا البلاغ قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة»), so it is true when the earlier decision was his own. A press that asks NO takedown keeps 0535's answer, whatever `took_down` is
-- (a replay of a resolve-with-takedown that was sent without the flag is `same`, as before).
--
-- FIX ROUND 1 (the Opus review of this batch, SF-1; the lead, 6 Dec 2026): `took_down` is the report's HISTORY, not the decision's. `report_restore` (0533) un-hides the content and dismisses the report but never clears `took_down` or `took_down_at`
-- (the CHECK at 0120 ties the two together, and a second restore needs `took_down`). So `took_down` alone answered `same` to a stale takedown press after takedown -> RESTORE (the report dismissed, the listing LIVE) and after takedown -> restore ->
-- reopen -> resolve WITHOUT a takedown: a 200 `tookDown: true` that wrote nothing, with the listing live, the very symptom this migration exists to remove. The leg now reads whether THIS decision is the one that hid the content:
-- `took_down AND took_down_at = resolved_at`. The door writes both from ONE now() in one transaction (0519: `v_now := now()`, `took_down_at = v_now`, `resolved_at = now()`), so the pair meets exactly when the decision being replayed hid something;
-- a restore, a reopen or a later resolve writes `resolved_at` alone and the pair stops meeting. It is the repo's own way of saying «only the hiding this report did» (0384, 0447, 0532). A NULL in either column (a pending report has no `resolved_at`)
-- makes the pair NULL, and the leg stays `IS TRUE`, so NULL reads as «not taken». It reads only the queue row the helper already locks: the target table is NOT read.
--
-- THE ACCEPTED EDGE, written here so the next reader finds a decision and not a drift, and WIDER than the first cut (the lead, 6 Dec 2026): a lost-answer replay of a takedown press whose content was ALREADY HIDDEN when that press landed answers `changed`
-- instead of `same`. The content may have been hidden by someone else, by another report, or by this report's OWN earlier decision before a reopen; in each case the door hid nothing in THIS decision (`hidden = 0`), so the pair does not meet.
-- Nothing is written either way and the content is down; only the sentence is less exact. The target table is NOT read to close it: the helper stays a read of the queue row it locks.
--
-- HOW IT REACHES THE HELPER. `p_action` carries `'takedown'` for a report press that asks one and NULL otherwise (`resolveReport` in core passes it; `restoreReport` takes no `seenStatus` and is unchanged). The helper reads `p_action` for a report
-- only as the exact word `takedown`; any other value reads as no takedown. For the other kinds it reads nothing new: `p_kind <> 'report'` keeps the leg off them (the complaint's `p_action` is its own and is read in its own branch).
--
-- WHAT CHANGES, AND WHAT DOES NOT. The whole 0535 body is copied. Three lines differ: the declared flag `took_`, the report's SELECT (it also reads `took_down AND took_down_at = resolved_at`, still the primary key and still `FOR UPDATE`, so the lock order is untouched), and the
-- generic `same` test. The other six branches, the NULL and kind checks, the lock and the complaint and moderator-cancel paths are byte for byte; the test file holds that with a diff of the two bodies. 0535 itself is applied and checksummed and is
-- not edited. No table, no index, no door is restated, so no door loses a grant.
--
-- THE GRANTS ARE RESTATED, as 0535 has them. A CREATE OR REPLACE of a definer loses its EXECUTE grants (the event trigger `mokawlon_functions_not_public` strips them from a REPLACED function), so the REVOKE and the GRANT follow the body.
-- The app role is the only caller; the worker and the read-only login are not.

CREATE OR REPLACE FUNCTION moderation_state_holds(p_kind text, p_key text, p_seen text, p_want text DEFAULT NULL, p_action text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid; s text; by_ uuid; cid uuid; cs complaint_status; act text; note_ text; open_ boolean; rev_at timestamptz; mark_ timestamptz; took_ boolean;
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
      SELECT status::text, resolved_by, took_down AND took_down_at = resolved_at INTO s, by_, took_ FROM reports WHERE id = p_key::uuid FOR UPDATE;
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
  -- A REPORT press that asks a TAKEDOWN (`p_action = 'takedown'`) is landed only if THIS decision hid the content (0536: `took_` is `took_down AND took_down_at = resolved_at`, read with the row; NULL reads as not taken): `took_ IS TRUE`. A press that adds a takedown to the caller's own earlier resolve WITHOUT one is a press that
  -- never landed, so it is `changed` (409 `state_changed`) and the listing is not left live behind a 200. A press that asks NO takedown, and every other kind, keeps 0535's answer: `p_kind <> 'report'` and `IS DISTINCT FROM`
  -- say what a NULL kind (refused above) and a NULL action (no takedown asked) mean, and `took_` is NULL for every kind but the report.
  IF p_want IS NOT NULL AND s = p_want AND by_ = me
     AND (p_kind <> 'report' OR p_action IS DISTINCT FROM 'takedown' OR took_ IS TRUE) THEN RETURN 'same'; END IF;
  RETURN 'changed';
END $$;
COMMENT ON FUNCTION moderation_state_holds(text, text, text, text, text, text) IS
  'pwR5-Q3a: does a queue item (listing, property, ad, request, report, verification by account, complaint by case number) still hold the state the moderator saw? Answers holds, changed, same (it holds what he asks for and HE decided it: a lost answer) or NULL (no row). Moderator-only. Reads the item FOR UPDATE, the row its door locks first, so the check and the door''s write are one step. Writes nothing. p_action and p_note are the complaint''s, and read only for it; p_action is also, for a report press that asks a takedown, the word ''takedown'' (0536): then `same` also needs THIS decision to have hidden the content (took_down AND took_down_at = resolved_at: a restore or a reopen breaks the pair). An unknown or NULL kind, or a NULL key, raises 22023 (moderation_kind).';
REVOKE ALL ON FUNCTION moderation_state_holds(text, text, text, text, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION moderation_state_holds(text, text, text, text, text, text) TO mokawlon_app;
