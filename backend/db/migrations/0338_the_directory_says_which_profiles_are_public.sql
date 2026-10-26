-- منصة مقاولون — the directory says which profiles are public, so a reader asking as somebody can ask for those.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `contractor_directory` states three of the public directory's four conditions (deleted, canary, suspended, the
-- last by its dates) and leaves the fourth, the stored `owner_visible` flag, which no door writes (the account's
-- triggers set it at a suspension or a deletion), to row security: `contractor_profiles_read` admits a profile that
-- is `owner_visible` or an elevated moderator's, and `contractor_profiles_own` admits the caller's own. Read as
-- nobody, that is the public set. C1 and C7 now read as the caller, to leave out the contractors the caller blocked
-- (W-8b, W-8c), and as the caller the own arm admits a hidden profile to its own contractor and the moderator's arm
-- admits every hidden profile to an elevated moderator. The dates and the flag disagree in one state: a suspension
-- whose end date has passed, until the worker's suspension_end_sweep ends it (0211) and the account's trigger restores
-- the flag. Measured by the W-8b/W-8c review in that state: the contractor, signed in, found their own card in the
-- directory and their own photographs in the gallery, and so did an elevated moderator; a guest and another account
-- did not.
--
-- So the view carries the flag and those two queries ask for it (`d.owner_visible`), whoever asks. The view does
-- not filter on it itself: its other readers (a contractor's own page, the saved list, the cursor's key) read it as
-- they read it before this, and changing what each of them shows is not this change.
--
-- A NEW COLUMN, AT THE END, and nothing else: the same nineteen columns in the same order, the same join and the
-- same WHERE, word for word 0202's. `CREATE OR REPLACE VIEW` may only append, and does not keep a view's options,
-- so `security_invoker` is stated again (as 0202 did). The grants are table-level (0202's `GRANT SELECT … TO
-- mokawlon_app, mokawlon_ro`) and cover the new column. `mokawlon_ro` cannot read this view before or after: it
-- holds no SELECT on `conversations`, which a policy on `accounts` reads, and schema-audit pins that refusal
-- (ANALYTICS_CANNOT_READ, owner decision G). It also holds no SELECT on `contractor_profiles.owner_visible`, so
-- this is a second reason for the same refusal, not a new one.
CREATE OR REPLACE VIEW contractor_directory WITH (security_invoker = true) AS
  SELECT a.id, a.slug, a.name, a.name_folded, a.image_url, a.about_me,
         a.city_id, a.region_id, a.verification_status, a.nafath_verified_at,
         a.created_at, a.search,
         p.is_available, p.rating_count, p.rating_avg, p.rating_score,
         p.avg_response_minutes, p.hourly_rate_minor, p.hourly_rate_text,
         p.owner_visible
    FROM accounts a
    JOIN contractor_profiles p ON p.account_id = a.id
   WHERE a.deleted_at IS NULL AND NOT a.is_canary
     -- THE TWO-COLUMN OVERLOAD, not the row form, and the difference is a
     -- grant (0202's reason): `account_is_suspended(a)` passes the whole row,
     -- which needs SELECT on every column of `accounts`.
     AND NOT account_is_suspended(a.suspended_at, a.suspended_until);
