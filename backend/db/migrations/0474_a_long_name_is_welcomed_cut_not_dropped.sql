-- 0474: a new account with a long name is welcomed, its name cut, instead of not at all (.git/mokawlon-2a/e2e-notify/
-- server-actions.md 3d-1; the owner, 16 Nov 2026, first-hand: «tell everyone about everything»).
--
-- The welcome's title is «أهلًا بك في مقاولون، » (21 characters) and the whole name (0374). A name may be 120 characters (the
-- register route) and a title at most 120 (0160's CHECK), so past 99 the CHECK refused the insert, core/auth.ts's savepoint
-- swallowed the refusal, and the account began with an empty inbox and nobody knew. The name is cut the way every quoted
-- name in a notice is (0454's notice_cut, 0462's rater): at 40, at a word, with «…». notice_cut is STRICT, so a blank name
-- still falls to «أحد المستخدمين». Nothing else moves: the same body as 0374, the same once (the title's prefix, which the
-- cut leaves whole), the same push left unsent, the same grant.
CREATE OR REPLACE FUNCTION account_welcome() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); acc accounts%ROWTYPE; welcome uuid;
BEGIN
  IF app_is_etl() OR me IS NULL THEN RETURN 0; END IF;
  SELECT * INTO acc FROM accounts WHERE id = me;
  IF NOT FOUND OR acc.created_at IS DISTINCT FROM now() THEN RETURN 0; END IF;
  INSERT INTO notifications (account_id, type, title, body, by_system, opens)
  SELECT me, 'system', 'أهلًا بك في مقاولون، ' || coalesce(notice_cut(nullif(app_trim(acc.name), ''), 40), 'أحد المستخدمين'),
         CASE WHEN EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = me)
              THEN 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك'
              ELSE 'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم' END,
         true, 'account'
   WHERE NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = me AND n.type = 'system' AND n.by_system
                        AND n.title LIKE 'أهلًا بك في مقاولون، %')
  RETURNING id INTO welcome;
  IF welcome IS NULL THEN RETURN 0; END IF;
  DELETE FROM outbox WHERE dedupe_key = 'push:' || welcome::text;
  RETURN 1;
END $$;
REVOKE ALL ON FUNCTION account_welcome() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_welcome() TO mokawlon_app;
