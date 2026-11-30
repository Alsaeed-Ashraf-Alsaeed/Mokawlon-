-- Up Migration
-- منصة مقاولون — 0529 (pathwalk round 5, batch B4b): the moderators' complaint queue says up front that ANOTHER moderator will decide a case, for the moderator who is tied to it, where it used to say so only after a press.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FAULT. `complaint_decide` refuses a moderator who is tied to a party of the case (`complaint_routed`, 42501, 0352; Decision W of 12 Sep: a moderator does not decide a case they
-- are part of) unless every live moderator is tied too (the deadlock permit: `complaint_undecidable`, 0165). The queue told the moderator the second half up front (`stuck`, 0282: «you may
-- decide despite your tie») and never the first: a tied moderator learned that another moderator would decide only by pressing a move and getting 409 `routed`. The report queue says it
-- up front, from the server's own per-row flag (`reports_routed_away`, 0399). This is that flag for complaints.
--
-- WHAT THIS CHANGES. Nothing about WHO may decide: not the door, not W, not the deadlock permit, not who is notified. It only lets the card say, before the press, what the door will say
-- after it, so the two cannot drift: the function is the door's own test (0352, `conflicted := complaint_conflict(app_account_id(), c.id); IF conflicted AND NOT complaint_undecidable(c.id)`)
-- read ahead, through the SAME two predicates, and a test runs the door beside it on every case.
--
-- 1. `complaint_routed_away(p_case)`, shaped as `complaint_stuck` (0282): asked PER ROW for the rows on the page (at most fifty), so the page stays one query, and moderator-only, FALSE for
--    anybody else, so a caller with no elevation learns nothing about the conflict graph. The four conditions, in the order the cheapest answers first:
--      * `app_is_moderator()`: a listed, live, elevated moderator (0403: or the owner's switch is open). A stranger, a moderator who has not stepped up and one who was revoked are told
--        FALSE, never an error;
--      * the case is OPEN (`complaint_statuses.is_open`): the card offers no move on a closed case, so there is nothing to refuse. This is the ONE place the function and the door differ, and it
--        is pinned by a test: the door asks the tie before it asks whether the case is open, so a tied moderator pressing a move on a closed case is still told `complaint_routed`;
--      * `complaint_conflict(app_account_id(), p_case)`: the moderator is tied to a party. The moderator is the FIRST argument, as at the door (0165: reversed, a party could veto a moderator by
--        naming them), so only the ties the moderator made can bar. The moderator who IS a party is tied too (the identity arm of `accounts_related`), as at the door: item 49 (a moderator who is
--        a party of the complaint) was answered SKIP by the owner on 27 Nov 2026, so he decides only at deadlock, as before, and this adds no separate bar;
--      * `NOT complaint_undecidable(p_case)`: a free moderator exists. The permit's existence clause is kept (a universal over no moderators is true), so it is the door's permit and not a copy of it.
--    `routed` and `stuck` are disjoint BY CONSTRUCTION: `stuck` is `NOT complaint_has_decider(case, false)`, which is `complaint_undecidable` for a signed-in moderator on an open case, so a card
--    never says both.
-- 2. THE COST, measured (EXPLAIN (ANALYZE, BUFFERS) at 5,000 cases, 3,000 open, three live moderators, the viewer tied to one case in ten, machine load about 9): the plan is the same
--    plan, since a function call is not a plan node, and the page does MORE work per row, not none. Per row, `routed` asks `complaint_conflict(me, case)` once (it reads every arm of the
--    tie, and for a viewer tied to nothing it has to read them all to say FALSE), and only for a row he IS tied to also `complaint_undecidable`, which walks the live moderators to the first
--    one who is free. So it costs about what `complaint_stuck` already costs for the same row, and the two together about double the decoration. Twenty rows, the page the app asks for:
--    40 ms before, 64 ms after (57 ms for a viewer tied to nothing). Fifty rows ALL tied to the viewer, the page no moderator has: 119 ms before, 343 ms after (32 ms and 80 ms at deadlock,
--    where the walk is one step). No table, no index, no new query shape: the page is still the keyset over `complaints` and the decoration by id (0282). A single definer that answers
--    `stuck` and `routed` from one pass over the moderators would halve it; it is not built here, because it would restate 0282's `stuck` and its pins.
-- 3. A NEW definer needs its OWN grants: the event trigger strips the defaults from every new function, so the app login is granted by name and the three others are revoked by name, as 0282 does for
--    `complaint_stuck`. Nothing else is restated: no existing function is replaced.
--
-- NOT HERE, ON PURPOSE. No change to `complaint_decide`, to W, to the deadlock permit or to who is notified; no party bar (item 49, skipped); the file stays readable to a tied moderator (the queue
-- has always shown him the whole case: hiding it would be a disclosure decision, and is not made here). The core, the route and the app are the next commits.

CREATE FUNCTION complaint_routed_away(p_case uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_is_moderator()
     AND EXISTS (SELECT 1 FROM complaints c JOIN complaint_statuses s ON s.status = c.status
                  WHERE c.id = p_case AND s.is_open)
     AND complaint_conflict(app_account_id(), p_case)
     AND NOT complaint_undecidable(p_case)
$$;
REVOKE ALL ON FUNCTION complaint_routed_away(uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_routed_away(uuid) TO mokawlon_app;
