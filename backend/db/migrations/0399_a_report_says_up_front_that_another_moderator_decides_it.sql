-- منصة مقاولون — 0399: a report's card can say, before the moderator taps, that ANOTHER moderator decides it.
--
-- OWNER, 9 November 2026, item 12: a moderator who is party to a report can neither decide it nor change it, so the
-- card must say so up front and not offer the buttons. Until now the only way to find out was to press a button and be
-- refused: `report_resolve` (0387's body) raises `report_routed` (42501) when
--
--     accounts_related(app_account_id(), reported_id) OR accounts_related(app_account_id(), reporter_id)
--
-- and the app learned it from that refusal's 409.
--
-- THE QUESTION, ASKED WITHOUT THE GRAPH. `accounts_related` is granted to nobody on purpose (0165): given to the app it
-- would answer "do these two arbitrary accounts have a job, a review, a complaint, a report or a quote between them"
-- for any pair, which is the conflict graph in one call. `moderation_bars()` is granted and is NOT this predicate: it
-- lists accounts, it leaves out moderators and the caller themselves, and the door refuses on a party who is a
-- moderator too. So this asks the narrower thing the door itself asks, of THESE report ids, FOR THE CALLER ONLY:
-- "which of these would my own press be refused on?" The first argument of `accounts_related` is always
-- `app_account_id()`, so the only edges it can see are the caller's own, which the caller already knows; the answer is
-- the report ids and nothing else, never who the other moderator is nor which party the tie runs to. It is the door's
-- predicate, character for character, with the door's NULL behaviour (a party that has gone is no tie), so the two
-- cannot disagree: the test runs the door on every case and demands the same answer.
--
-- A caller who is not an elevated moderator gets nothing, as `moderation_bars` does: a queue asking "what would refuse
-- me" from a session that has not stepped up is an empty screen, not an error, and an error would tell a stranger the
-- question exists. The array is cut at 100 (twice the queue's largest page, 50) so the function cannot be made to run
-- the predicate over an unbounded list; ids past it are not answered.
--
-- `report_restore` has NO such refusal in the database today (0315/0377): a tied moderator can put a takedown back. That
-- is not this migration's to change and no client sends it; it is named here so the next reader finds it.
CREATE FUNCTION reports_routed_away(p_ids uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id
    FROM reports r
   WHERE app_is_moderator()
     AND r.id = ANY (p_ids[1:100])
     AND (accounts_related(app_account_id(), r.reported_id)
          OR accounts_related(app_account_id(), r.reporter_id))
$$;
COMMENT ON FUNCTION reports_routed_away(uuid[]) IS
  'Which of these reports (at most 100) another moderator must decide, because the CALLER is tied to a party: the door''s predicate (report_resolve, 0387), as a read. Moderator-only, ids only, no party or moderator named.';
REVOKE ALL ON FUNCTION reports_routed_away(uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION reports_routed_away(uuid[]) TO mokawlon_app;
