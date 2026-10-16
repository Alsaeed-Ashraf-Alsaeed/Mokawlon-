-- منصة مقاولون — the app removes no completed job and no contractor profile.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- mokawlon-2a's reviewer, LB-6g F4, carried in backend/db/README.md until this file. `mokawlon_app`
-- held DELETE on `contractor_jobs_done` and on `contractor_profiles`, and the FOR ALL own policy on
-- each let a signed-in contractor remove their own rows.
--
-- - A completed job: 0331 kept the DELETE as the "hide" 0180's declaration meant. The owner decided
--   on 15 October 2026 that a contractor may not remove a completed job, which the Firebase app never
--   allowed either.
-- - The profile: deleting the row cascades, measured before this file, to the contractor's rows in six
--   tables: `contact_proofs`, `contractor_criteria_avg`, `contractor_jobs_done`,
--   `contractor_portfolio`, `contractor_service_areas` and `contractor_trades`. Through the portfolio,
--   it also sets `ideabook_items.portfolio_id` to NULL in other accounts' ideabooks. The owner's answer
--   of 17 September 2026 is that deletion erases nothing: an account is marked deleted and every record
--   is kept.
--
-- Nothing loses a path, measured before this file. No route, core query, site or app code deletes
-- from either table. No function or migration does. The data load connects as the owner. Account
-- deletion is a soft delete, which fires none of the cascades.
--
-- The two own policies are left as they are. `contractor_profiles_own` still admits the contractor's
-- INSERT and UPDATE, which the declaration keeps. `contractor_jobs_done_own` now admits only reads
-- that `contractor_jobs_done_read` already admits, and a policy naming a command its role holds no
-- grant for admits nothing, as `project_plans_party` has for analytics since 0190.
REVOKE DELETE ON contractor_jobs_done, contractor_profiles FROM mokawlon_app;

UPDATE app_write_surface
   SET del = false,
       why = 'written by request_complete and plan_recount, definer doors, and by the load; the app writes none of it and removes none, since a completed job stays'
 WHERE table_name = 'contractor_jobs_done';

UPDATE app_write_surface
   SET del = false,
       why = 'a contractor edits their own rate and availability; every aggregate is locked; the row is never removed, since that would erase their jobs, portfolio, trades, areas, averages and proofs'
 WHERE table_name = 'contractor_profiles';

-- AND THE DECLARATION'S OWN COMMENT. It said the declaration is "checked against the database at
-- migration time, so it cannot drift". 0180's check ran once, when that migration applied, and read
-- INSERT and UPDATE from the grants made to the app by name. What holds the declaration since is
-- 0180_grants's test, which asks through the functions that fold every grant and every inherited
-- membership (GR-1).
COMMENT ON TABLE app_write_surface IS
  'Every table mokawlon_app may write, with the reason. 0180 checked it against the database once, '
  'when it applied; 0180_grants''s test holds it since, asking through the functions that fold every '
  'grant and every inherited membership.';
