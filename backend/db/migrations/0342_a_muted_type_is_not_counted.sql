-- منصة مقاولون — a type the reader muted is not counted on the badge.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The app's badge counts what its list would show, after the reader's own channel switches
-- (NotificationsCubit._applyUnread counts after `NotificationPrefs.allows(type)`): a muted channel never
-- shows a number nothing in the list accounts for. The switches are the device's, so the server cannot
-- know them; the badge takes them. K2 and K3 hand the muted types here; K1 is not filtered, because the
-- app filters its rows itself and decides from what came back whether there is more (the phone lane's
-- W-8i ask, item 4).
--
-- WHAT IT TAKES IS A SET OF TYPES, NEVER AN ACCOUNT. 0160 removed an account parameter that defaulted to
-- the caller, because a default is not a check (schema-audit: a function that derives the caller must not
-- take one). The count is still the caller's own, by `app_account_id()`; `p_muted` only narrows it.
-- Defaulting to none, so a caller that names no type counts every type, as before.
--
-- A new signature, so the old function is DROPPED, not replaced: CREATE OR REPLACE cannot add an argument.
-- Core is its only caller, and the zero-argument call resolves to this one by the default. Same volatility,
-- security and search_path as 0337's; the grant restated by name (bootstrap's event trigger revokes the
-- app's EXECUTE from a SECURITY DEFINER that a CREATE touches; see 0210, 0211, 0337).
--
-- THE CAP BOUNDS WHAT IS COUNTED, NOT WHAT IS READ, so the index is re-keyed by type. The first form kept
-- `notifications_unread (account_id, id DESC) WHERE NOT read` and filtered `type <> ALL(p_muted)` on its rows:
-- the LIMIT 21 then stopped at twenty-one rows that COUNT, after reading past every unread row of a muted type
-- (rev11, the W-8i review's F1, measured as the app role through this function: 10,000 unread muted rows among
-- 310,000 interleaved, 3,439 buffers — every page of the table — for an answer of 5; K3 asks on every wake). And
-- the muted rows are the ones that pile up: the app hides them, the badge no longer shows them, so nothing marks
-- them read, and notifications are kept. Keyed (account_id, type, id) WHERE NOT read, the count asks for the types
-- NOT muted, `type = ANY(...)`, an index condition, so a muted row is never reached (rev11's measured shape: the same
-- answer in 13 buffers). It REPLACES the old index rather than sitting beside it: nothing read it in id order —
-- the read mark goes by primary key and the all-read mark by the account alone, which both keys begin with — so a
-- row's insert writes one unread entry, as before, and the key still ends in `id`.
--
-- A NULL among the muted names would make `<> ALL` NULL for every row; the set is cleared of it first. Unreachable
-- through the route's pattern or core's typed list, and closed anyway.

DROP FUNCTION notifications_unread_count();

-- The badge's count (K2, K3): the caller's unread rows of the types they did not mute.
DROP INDEX notifications_unread;
CREATE INDEX notifications_unread ON notifications (account_id, type, id) WHERE NOT read;

CREATE FUNCTION notifications_unread_count(p_muted notification_type[] DEFAULT '{}')
RETURNS TABLE (count int, capped boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n::int, n > 20 FROM (
    SELECT count(*) AS n FROM (
      SELECT 1 FROM notifications x
       WHERE x.account_id = app_account_id() AND NOT x.read
         AND x.type = ANY(ARRAY(SELECT t FROM unnest(enum_range(NULL::notification_type)) t
                                 WHERE t <> ALL(array_remove(coalesce(p_muted, '{}'), NULL))))
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = app_account_id() AND b.blocked_id = x.actor_id)
       LIMIT 21) capped_scan) t
$$;

REVOKE ALL ON FUNCTION notifications_unread_count(notification_type[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION notifications_unread_count(notification_type[]) TO mokawlon_app;
