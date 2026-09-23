-- Up Migration

-- 0282 — batch 45 fix (mokawlon-c8): the moderator's queue page stops paying for the whole
-- register to paint twenty-one rows.
--
-- Measured by c8 at 5,000 cases (3,000 open, 3 live moderators): the page as shipped took
-- 4.4 s and 4.26 million buffer hits; 98% of it was `complaints_no_decider()` LEFT JOINed to
-- the page — a whole-table answer evaluated in full on every request, returning zero rows —
-- and the rest the view decorating 3,000 rows before the sort took 21. Two changes, both in
-- core: the page is chosen from `complaints` by keyset first (the partial `complaints_open`
-- index) and decorated by id afterwards; and `stuck` is asked PER ROW, for the rows on the
-- page, through this door — moderator-only, false for anybody else, so a caller with no
-- elevation learns nothing about which cases nobody can decide.

CREATE FUNCTION complaint_stuck(p_case uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_is_moderator()
     AND EXISTS (SELECT 1 FROM complaints c JOIN complaint_statuses s ON s.status = c.status
                  WHERE c.id = p_case AND s.is_open)
     AND NOT complaint_has_decider(p_case, false)
$$;
REVOKE ALL ON FUNCTION complaint_stuck(uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_stuck(uuid) TO mokawlon_app;

-- The whole register, newest first, for the queue without a status filter (Q7, `open` absent)
-- and for the closed half (`open=false`, which no partial index covers): measured at 5,000
-- rows as a Seq Scan + top-N sort, 62 ms, before this index. The open half keeps
-- `complaints_open`. Every sort index ends in `id` (the keyset's tiebreak).
CREATE INDEX complaints_registered ON complaints (registered_at DESC, id);
