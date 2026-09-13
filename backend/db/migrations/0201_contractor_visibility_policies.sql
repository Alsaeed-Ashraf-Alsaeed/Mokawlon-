-- منصة مقاولون — the two contractor tables whose visibility rule was a promise.
--
-- ## OWNER DECISION, 14 September 2026 (YOUR-STEPS AO)
--
-- Nineteen of sixty-five tables with RLS enabled have no read barrier at all:
-- permissive policies are OR'd, so one `USING (true)` beside any number of
-- others makes the security qual constant true. The table still reports
-- `relrowsecurity`, its policies are still named and reviewed, and nothing
-- filters. Asked what to do about the eight contractor tables in that set — the
-- ones holding a person's data — the owner said do the best.
--
-- ## THE BEST IS NOT "ADD A PREDICATE TO ALL EIGHT"
--
-- Most of them are a public directory: a contractor's trades, service areas,
-- jobs done, criteria averages. `USING (true)` is the correct and deliberate
-- spelling of "this is public", and inventing a predicate for it would be
-- ceremony that costs query plans and protects nobody.
--
-- TWO OF THE EIGHT HAVE A REAL VISIBILITY RULE, and in both cases the rule lives
-- only in whichever query remembers it:
--
--     contractor_portfolio.is_hidden     the contractor's own switch for work
--                                        they no longer want shown
--     contractor_comments_legacy.deleted_at   a soft delete
--
-- AND ONE OF THEM WAS ALREADY PUBLISHED BY A QUERY THAT FORGOT. The contractor
-- detail page selected the portfolio strip AND its count with no `is_hidden`
-- clause at all, on a public page, so photographs their owner had hidden were on
-- the profile and in the total — fixed in `f4c6f7f8`, and nothing in the
-- database could have stopped it, because `USING (true)` grants everything and
-- the query was the only filter there was.
--
-- That is the whole argument for this migration. Not "RLS everywhere" — a
-- backstop under the one rule that had already failed.
--
-- ## WHAT THE POLICIES SAY
--
-- Permissive policies are OR'd, so each table keeps its owner arm and the read
-- arm narrows. A contractor still sees their own hidden work and their own
-- deleted comments; nobody else can reach either, however a query is written.
--
-- ## AND THIS MAKES BOTH TABLES REAL BARRIERS, which has a consequence
--
-- A constant-true security qual switches the leakproofness rule off: with no
-- barrier, any operator can be an index condition. These two now HAVE a barrier,
-- so a non-leakproof qual on them can no longer reach an index. Nothing in the
-- API depends on that — C4, C7 and C8 filter with `NOT is_hidden` (a bare
-- boolean, no operator function) and join on `uuid_eq`, and the gallery index is
-- PARTIAL on `NOT is_hidden`, which is a plan-time implication proof rather than
-- a qual and is unaffected. Measured after this migration rather than assumed.
--
-- `ideas.ts` carries a long note saying the rule does not bind on
-- `contractor_portfolio`. That note is now wrong and is corrected in the same
-- commit, and `0190_rls.test.mjs`'s pinned list of collapsing tables drops from
-- nineteen to seventeen — which is the assertion working, not a break.
DROP POLICY contractor_portfolio_read ON contractor_portfolio;
CREATE POLICY contractor_portfolio_read ON contractor_portfolio
  FOR SELECT USING (NOT is_hidden);

DROP POLICY contractor_comments_legacy_read ON contractor_comments_legacy;
CREATE POLICY contractor_comments_legacy_read ON contractor_comments_legacy
  FOR SELECT USING (deleted_at IS NULL);
