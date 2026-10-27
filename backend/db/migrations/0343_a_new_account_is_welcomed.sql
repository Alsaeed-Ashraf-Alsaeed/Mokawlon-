-- منصة مقاولون — a new account is welcomed: its first inbox row, written in the transaction that made it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- On Firebase the app writes `NotificationEvents.welcome` into the new user's inbox right after it stores the
-- account (AuthCubit.storeUserDataFromCubit), and so does the site's Firebase sign-up (firebaseSignupEngine.ts):
-- what proves to a new user that notifications work, on the screen where they have just allowed them. On the new
-- backend no client writes another row into an inbox, its own included (0160 revokes INSERT from the app role), and
-- A3 wrote none, so a new account's inbox was empty on either front end (the phone lane's W-8i ask, item 3).
--
-- account_welcome() is the door, called by core's A3 (register) after the account is named, its profile made and its
-- consent recorded, in a savepoint of A3's own transaction: a failed welcome must not turn a created account into a
-- failed sign-up (the app's rule, kept), and a sign-up that rolls back takes its welcome with it.
--
--   - THE CALLER'S OWN, AND ONLY A NEW ONE. It derives the account (app_account_id()) and takes none, and it writes
--     only in the transaction that created that account: `accounts.created_at` defaults to now(), which is the
--     transaction's start. So no later call — a client's, a retry's, one after the row was deleted (K6) — can welcome
--     anybody again, and nobody can be welcomed twice by calling it twice in one sign-up (NOT EXISTS, one probe of
--     notifications_system_recent).
--   - NONE FROM THE ETL: a migrated account was welcomed on Firebase, if ever, and its row came with it.
--   - The copy is NotificationEvents.welcome's, the site's events.ts `welcome` word for word: the title names the
--     account (`_name`: «أحد المستخدمين» when blank — blank as either client trims it, app_trim, 0339), and the body
--     is by role — a contractor is an account with a
--     profile (A3 makes it before this is called).
--   - type `system`, by the system, no actor and no target: a tap opens nothing, as on Firebase.
--   - NEVER A PUSH. On Firebase it is «deliberately the one notification that never arrives as a push»
--     (webapp/spec/notifications.md, Journey 18): no device token is on file when it is written, so it lands as an
--     inbox row and a badge. Here every notice queues its push (trg_notifications_emit), and the worker sends it
--     later, to whatever token the device has registered by then — V1 runs a moment after sign-up, so the welcome
--     would race the device to it (rev11, the W-8i review). The door takes its own push job back in the same
--     transaction; the live inbox's `realtime` notify is untouched, so an open stream still shows the row.
--   - It answers how many it wrote, 0 or 1: a count nothing keeps.

-- Up Migration

CREATE FUNCTION account_welcome() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); acc accounts%ROWTYPE; welcome uuid;
BEGIN
  IF app_is_etl() OR me IS NULL THEN RETURN 0; END IF;
  SELECT * INTO acc FROM accounts WHERE id = me;
  IF NOT FOUND OR acc.created_at IS DISTINCT FROM now() THEN RETURN 0; END IF;
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT me, 'system', 'أهلًا بك في مقاولون، ' || coalesce(nullif(app_trim(acc.name), ''), 'أحد المستخدمين'),
         CASE WHEN EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = me)
              THEN 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك'
              ELSE 'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم' END,
         true
   WHERE NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = me AND n.type = 'system' AND n.by_system
                        AND n.title LIKE 'أهلًا بك في مقاولون، %')
  RETURNING id INTO welcome;
  IF welcome IS NULL THEN RETURN 0; END IF;
  DELETE FROM outbox WHERE dedupe_key = 'push:' || welcome::text;
  RETURN 1;
END $$;

COMMENT ON FUNCTION account_welcome() IS
  'A3 welcomes the account it made (0343): the caller''s own, only in the transaction that created it, once; '
  'NotificationEvents.welcome''s copy, by role; none from the ETL; answers 0 or 1.';

REVOKE ALL ON FUNCTION account_welcome() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_welcome() TO mokawlon_app;
