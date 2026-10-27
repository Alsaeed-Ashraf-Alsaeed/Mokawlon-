-- منصة مقاولون — a contact tells the contractor: «تواصل جديد», when somebody taps call or WhatsApp on their profile.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- On Firebase the app's contractor page writes NotificationEvents.contractorContacted into the contractor's inbox when
-- a signed-in visitor opens a call or WhatsApp to them (each_worker_page's notifyContacted), once per visit of the page;
-- the site's ContactLeadLive does the same through its Firestore `notify`. On the new backend a client writes no inbox
-- row (0160), and nothing wrote this one, so a contractor was never told of a lead from either front end (the phone
-- lane's W-8i ask, item 1).
--
-- contractor_contacted(p_contractor) is the door, called by core for the API's C9 — the plan's contact route
-- (docs/YOUR-STEPS.md: signed-in, blocked-checked, thirty a day), which since the owner's AQ hands over no number (it is
-- public) and stays the rate-limited notice:
--
--   - THE CALLER IS THE ACTOR, the contractor the recipient; no phone and no name comes from the client. The copy is
--     the server's, NotificationEvents.contractorContacted's word for word: «تواصل جديد» / «{name} فتح تواصلًا معك من
--     خلال ملفك في مقاولون», the caller's account name, «أحد المستخدمين» when blank (app_trim, 0339). Its target is the
--     contractor's own profile, as on Firebase. WHAT IT PUBLISHES: the caller's name to the one contractor they chose to
--     contact — the server's notices name a customer by their account name to a contractor they engage (0299, 0300) —
--     and never the caller's phone or id: K1 and K3 publish no actor (core's notifications.ts), where Firebase's row
--     carried the caller's phone.
--   - ONLY A CONTRACTOR THE PUBLIC CAN SEE: one in contractor_directory (not deleted, not a test account, not
--     suspended) whose page is shown (owner_visible). Anything else — nobody, a customer, a hidden contractor, oneself —
--     writes nothing.
--   - ONCE PER CALLER AND CONTRACTOR A DAY. The app announced once per visit of the page, because «coming back days
--     later genuinely is a new approach» (each_worker_page's _announcedContact); the server cannot see a visit, so it
--     keeps one notice per pair per twenty-four hours, one probe of notifications_contact_told. And the door is metered
--     per caller (`contact_notice`: ten an hour, thirty a day, the plan's ceiling), so nobody can spray every
--     contractor's inbox: a notification door any account can knock on. The pair's check comes first and writes nothing, so a second tap spends no share.
--   - ONE AT A TIME PER PAIR. Two taps of one caller arriving together — two devices, the app and a browser tab, a
--     retry — each passed the told-today check before either wrote, and the contractor was told twice (rev11, the
--     W-8i review's F2: two transactions held open, the second seen waiting on the meter's row, answers 1 and 1, two
--     notices). So the door first takes a transaction lock on the pair, before the check: the second waits, and its
--     check, a statement after the lock and so a fresh snapshot under READ COMMITTED, sees the first's row. Taken before
--     the meter's row lock, in every call, so the two are always taken in one order.
--   - A contractor who blocked the caller still gets the row, as every door's notice does; their inbox and badge leave
--     it out (0337) and the push worker drops the push (push_allowed).
--   - None from the ETL. It answers how many it wrote, 0 or 1, which the route does not tell the caller (204 either way):
--     whether a notice was written would tell a blocked caller nothing, and a hidden contractor's state nothing.

-- Up Migration

-- The pair's "told today" check: account_id = the contractor, actor_id = the caller, and a range on created_at. An
-- existence probe, not a page, so ascending: a DESC key would be an ordered index the audit holds to a tiebreak.
CREATE INDEX notifications_contact_told ON notifications (account_id, actor_id, created_at)
  WHERE type = 'contactRequest' AND NOT by_system;

CREATE FUNCTION contractor_contacted(p_contractor uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF app_is_etl() OR me IS NULL OR p_contractor IS NULL OR p_contractor = me THEN RETURN 0; END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN RETURN 0; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('contractor_contacted ' || me::text || ' ' || p_contractor::text, 0));
  IF EXISTS (SELECT 1 FROM notifications n
              WHERE n.account_id = p_contractor AND n.actor_id = me AND n.type = 'contactRequest' AND NOT n.by_system
                AND n.created_at > now() - interval '24 hours') THEN
    RETURN 0;
  END IF;
  IF NOT rate_limit_take('contact_notice', me::text, 10, interval '1 hour', 30) THEN RETURN 0; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'contactRequest', 'تواصل جديد',
          coalesce(my_name, 'أحد المستخدمين') || ' فتح تواصلًا معك من خلال ملفك في مقاولون',
          'worker', p_contractor, me, false);
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

COMMENT ON FUNCTION contractor_contacted(uuid) IS
  'A contact tells the contractor (0344): the caller is the actor, the copy the server''s; only a contractor the public '
  'can see; once per pair a day, and metered per caller (contact_notice); none from the ETL; answers 0 or 1.';

REVOKE ALL ON FUNCTION contractor_contacted(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION contractor_contacted(uuid) TO mokawlon_app;
