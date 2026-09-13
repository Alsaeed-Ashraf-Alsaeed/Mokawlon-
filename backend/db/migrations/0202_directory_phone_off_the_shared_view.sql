-- منصة مقاولون — take the phone back out of the shared view, and serve it to the
-- app another way.
--
-- ## 0200 BROKE THE REPORTING ROLE, COMPLETELY (`mokawlon-2f` measured it)
--
--     as mokawlon_ro:  SELECT count(*) FROM contractor_directory
--                      ERROR: permission denied for table accounts
--
-- Not the phone column. The whole view, including a bare count.
--
-- `0020_identity.sql:1149` hides seven columns from the analytics role and names
-- `phone` first. `contractor_directory` is `security_invoker = true`, so
-- privileges are checked as the CALLER — and a caller who lacks one column the
-- view SELECTs is refused the view entire. Before 0200 the view named twelve
-- `accounts` columns and `mokawlon_ro` held all twelve; 0200 made it thirteen
-- and the thirteenth was the one deliberately withheld.
--
-- The same migration then did `GRANT SELECT ON contractor_directory TO
-- mokawlon_ro` — a grant saying yes over column privileges saying no.
--
-- ## THE DECISION WAS ABOUT PUBLISHING, NOT ABOUT ANALYTICS
--
-- AQ asked whether a contractor's phone is public and the answer was yes. That
-- is an answer about what the SITE and the API publish. Reading it as "and the
-- reporting role should hold it too" widens it past what was asked, and 0020
-- named `phone` first in a list of seven and meant it.
--
-- So the shared view goes back to being phone-free, and the one route that needs
-- the number reads it where it lives. Analytics keeps the directory it had
-- yesterday, the app gets the phone, and the 0020 decision stands untouched.
--
-- ## WHY NOT A SECOND VIEW
--
-- A `contractor_directory_app` would duplicate seventeen columns to add one, and
-- the two would drift — the failure this branch has spent the week on. C2 reads
-- the number with a scalar subquery against `accounts` instead: one row, one
-- index lookup on the primary key, and no second definition of what a contractor
-- is. `mokawlon_app` holds `accounts.phone` (0199 revoked five columns from it
-- and phone was deliberately not among them), so only the app can do it.
--
-- ## THE GUARD THAT WAS MISSING
--
-- Nothing read this view as `mokawlon_ro`. Thirteen db test files mention the
-- role and none for this view, so the regression was invisible — the guard and
-- the fixture absent in the same place, which is the third time that exact shape
-- has produced a defect here. `0180_grants.test.mjs` now reads it as that role.
DROP VIEW IF EXISTS contractor_directory;
CREATE VIEW contractor_directory WITH (security_invoker = true) AS
  SELECT a.id, a.slug, a.name, a.name_folded, a.image_url, a.about_me,
         a.city_id, a.region_id, a.verification_status, a.nafath_verified_at,
         a.created_at, a.search,
         p.is_available, p.rating_count, p.rating_avg, p.rating_score,
         p.avg_response_minutes, p.hourly_rate_minor, p.hourly_rate_text
    FROM accounts a
    JOIN contractor_profiles p ON p.account_id = a.id
   WHERE a.deleted_at IS NULL AND NOT a.is_canary
     -- THE TWO-COLUMN OVERLOAD, not the row form, and the difference is a
     -- grant. `account_is_suspended(a)` passes the whole row, which needs
     -- SELECT on every column of `accounts` — the same class of failure this
     -- migration is repairing, one layer along.
     AND NOT account_is_suspended(a.suspended_at, a.suspended_until);

GRANT SELECT ON contractor_directory TO mokawlon_app, mokawlon_ro;
