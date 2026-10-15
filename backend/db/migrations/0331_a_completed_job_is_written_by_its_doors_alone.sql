-- منصة مقاولون — a completed job is written by the doors that complete it, and the app may only remove its own.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- mokawlon-2a's reviewer, LB-6e F7, carried in backend/db/README.md until this file. `mokawlon_app`
-- held column INSERT and UPDATE on `contractor_jobs_done`'s `title`, `completed_at` and
-- `legacy_date_text`, and the `contractor_jobs_done_own` policy, FOR ALL on a contractor's own rows,
-- let a signed-in contractor through — while 0180's `app_write_surface` row said "the app may only
-- hide a row". No route issued either statement, and nothing else stood between a contractor and
-- retitling or redating their own completed job. Those are the two columns the load keeps clean: the
-- title is where it keeps a customer's phone number out (LB-6e), and the date is where it writes the
-- stand-in in place of a time it cannot read. The INSERT already failed, but only at row security:
-- `account_id` and `legacy_job_id` have no default and no grant, so a new row never met the policy's
-- check. A refusal that rests on that is not a decision.
--
-- The writers are unaffected, measured before this file: `request_complete` (0256, 0306), the app's
-- door, and `plan_recount` (0329), the schedule's, are both SECURITY DEFINER and owned by
-- `mokawlon_owner`; the data load connects as the owner; no route, core query or app code writes the
-- table.
--
-- DELETE stays: a contractor removes their own row, through the own policy, which is the "hide" 0180
-- means. The table-level REVOKE takes every column grant of the two privileges with it, so no column
-- is left behind if one was ever granted on its own.
REVOKE INSERT, UPDATE ON contractor_jobs_done FROM mokawlon_app;

UPDATE app_write_surface
   SET ins = false,
       upd = false,
       why = 'written by request_complete and plan_recount, definer doors, and by the load; the app may only remove its own row'
 WHERE table_name = 'contractor_jobs_done';
