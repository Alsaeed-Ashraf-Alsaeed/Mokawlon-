-- منصة مقاولون — a read that can return no row is revoked, so a query against it fails instead of answering zero.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- GR-1, carried in backend/db/README.md until this file. schema-audit's "and no role holds SELECT it
-- can never use" named thirteen grants in its KNOWN list, each a SELECT that returns no row to the
-- role holding it, in any session:
--
-- - Analytics' column grants on `conversations`, `messages`, `ideabooks`, `ideabook_items`,
--   `notifications` and `push_tokens`. `app_hide_cols` in 0140, 0150 and 0160 hid each table's
--   private columns from analytics and gave the rest back by name, while every policy on the six
--   keys on `app_account_id()`, which believes only the app and the owner. Every analytics query on
--   them returned a plausible zero (mokawlon-2a's reviewer found the class, LB-6g F3; the folded
--   sweep found the six, GR-1).
-- - Analytics' and the app's SELECT on `app_write_surface` and `complaint_counters`, and the app's on
--   `moderators` and `outbox`. Row security is on for the four and no policy exists, which shows
--   every role but the owner no row (GR-1 F2). Measured before this file: every function that names
--   the four is a definer except `trg_outbox_wake`, a trigger the definers' own inserts fire, which
--   only signals a new row's id; no view reads any of them; no route, core query, site or app code
--   reads them; the data load and its checks connect as the owner. 0020's comment that the app "may
--   see who a moderator is" never held: with no policy, the app saw no row of the list, and who is a
--   moderator reaches it through the definers that ask.
-- - The worker's SELECT on `project_plans`, granted by 0195 for the `project_plans_party` policy that
--   names it. The policy admits a party to the plan, and `app_account_id()` never believes the worker,
--   so with a real plan in place it read no row with no account set, as the customer or as the
--   contractor (mokawlon-2a's reviewer, GR-1 G3). 0195's "the one read it genuinely has" and "without
--   this the policy admits nobody", and 0190's "AND THE GRANT THAT MAKES THE WORKER'S NAME IN IT MEAN
--   SOMETHING", were untrue; this file supersedes them. The worker reads through definers alone now,
--   which is what `bootstrap.sql` says it does.
--
-- REVOKED RATHER THAN GIVEN A POLICY, as 0190 revoked analytics' twelve plausible zeros. A revoke
-- shows no role anything it sees today, and makes the query fail loudly instead of answering zero. A
-- policy would let analytics read what the six keep for every account, and that is a disclosure for
-- the owner to decide (backend/db/README.md lists what it would show). The policies themselves are
-- left as they are: one that names a role holding no grant admits nobody, as `project_plans_party`
-- has for analytics since 0190.
--
-- A table-level REVOKE takes every column grant of the privilege with it, so no column is left behind
-- of the ones `app_hide_cols` gave back by name. Nothing else any of the three roles holds on these
-- tables changes.
REVOKE SELECT ON conversations, messages, ideabooks, ideabook_items, notifications, push_tokens
  FROM mokawlon_ro;
REVOKE SELECT ON app_write_surface, complaint_counters FROM mokawlon_app, mokawlon_ro;
REVOKE SELECT ON moderators, outbox FROM mokawlon_app;
REVOKE SELECT ON project_plans FROM mokawlon_worker;

-- AND THE TWO PREDICATES THE WORKER HELD ONLY FOR THAT READ. 0258 granted the worker EXECUTE on
-- `app_is_moderator()` and `plan_role_of(uuid)` as "the predicates policies evaluate underneath the
-- worker's own reads": every definer named in a policy expression on a table the worker may SELECT.
-- With no table left to SELECT, that set is empty, and no code the worker runs calls either (its
-- definers run as the owner, and the owner calls them).
REVOKE EXECUTE ON FUNCTION app_is_moderator(), plan_role_of(uuid) FROM mokawlon_worker;
