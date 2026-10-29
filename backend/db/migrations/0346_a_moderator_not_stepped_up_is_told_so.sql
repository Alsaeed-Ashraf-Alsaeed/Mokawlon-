-- منصة مقاولون — a moderator who has not stepped up is asked to, not turned away: the caller's own place on the list.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The website's /admin gate on the new backend (W-12a1) asks two things, to tell «هذه الصفحة للمشرفين» from the step-up
-- form: is the caller a moderator, and is this sign-in stepped up. Both were app_is_moderator() — B1's `isModerator`
-- selects it, and core's amModerator is it — and app_is_moderator() is the STEP-UP: a live session, a live elevation on
-- its family, a live `moderators` row (0020). So a listed, enrolled moderator who had not stepped up read as a
-- stranger, and the form that steps them up never drew (the site lane's reviewer, W-12 F0, measured on real rows).
--
-- The list itself is not the app's to read: 0332 revoked its SELECT on `moderators`, which no policy opened, and who
-- is a moderator reaches the app through the definers that ask. This is one more: app_is_listed_moderator(), a live
-- `moderators` row for app_account_id() — nothing about the session, nothing about an elevation. It takes no argument
-- and answers about the caller alone, as app_is_moderator() does, so there is nobody else to ask it about.
--
-- WHAT IT TELLS, and whom: a signed-in caller, whether THEY are on the list. A7 tells them already —
-- moderator_totp_challenge refuses `forbidden` to anyone not on it before any code is checked — so this adds nothing
-- the caller could not learn; it spares the form a refused step to learn it.
--
-- NOT A GUARD. Nothing a moderator may do turns on it: every policy and every moderator-only door still asks
-- app_is_moderator(). It decides only which of two refusals a page draws.

CREATE FUNCTION app_is_listed_moderator() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators m WHERE m.account_id = app_account_id() AND m.revoked_at IS NULL)
$$;

COMMENT ON FUNCTION app_is_listed_moderator() IS
  'Is the caller on the moderators list, not revoked (0346)? Whether or not this sign-in is stepped up: the /admin gate '
  'tells «prove it is you» from «not for you» by it. Never a guard — what a moderator may do is app_is_moderator()''s.';

REVOKE ALL ON FUNCTION app_is_listed_moderator() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION app_is_listed_moderator() TO mokawlon_app;
