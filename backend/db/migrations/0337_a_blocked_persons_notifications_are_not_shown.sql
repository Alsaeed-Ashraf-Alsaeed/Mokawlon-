-- منصة مقاولون — a blocked person's notifications are not shown, and not counted.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The app's inbox hides every row whose actor the reader has blocked and counts its badge after that
-- (NotificationsCubit._visible; webapp/spec/notifications.md, the block table: "the row is hidden and
-- does not count toward the badge"), while the server keeps the row, so an unblock finds it, and only
-- suppresses the push (0160's push_allowed). The new backend withholds a row's actor from every
-- reader (core's notifications.ts, WHO CAUSED IT IS NOT PUBLISHED), so no client of it can hide those
-- rows: a website build for it drew them. So the server does what the app did. Core's K1 leaves them out
-- of the list inside its query; this leaves them out of the badge, so the two agree.
--
-- The badge stays a definer, as 0160 made it, so the block is named by its own blocker
-- (`app_account_id()`), never read through `blocks_own`. A row with no actor (the welcome, a verification,
-- a sponsored ad's decision, anything the system wrote) is never left out: NOT EXISTS finds no block for
-- a NULL. Same signature, volatility and settings as 0160's.
CREATE OR REPLACE FUNCTION notifications_unread_count()
RETURNS TABLE (count int, capped boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n::int, n > 20 FROM (
    SELECT count(*) AS n FROM (
      SELECT 1 FROM notifications x
       WHERE x.account_id = app_account_id() AND NOT x.read
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = app_account_id() AND b.blocked_id = x.actor_id)
       LIMIT 21) capped_scan) t
$$;

-- Restated because it is removed: bootstrap's event trigger revokes the app's EXECUTE from a SECURITY
-- DEFINER that CREATE OR REPLACE touches (see 0210, 0211). The grant is 0160's, by name.
REVOKE ALL ON FUNCTION notifications_unread_count() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION notifications_unread_count() TO mokawlon_app;
