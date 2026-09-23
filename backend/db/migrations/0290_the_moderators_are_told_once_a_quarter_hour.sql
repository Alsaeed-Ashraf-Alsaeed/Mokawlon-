-- Up Migration

-- 0290 — batch 47 fix (mokawlon-c8): the moderators' notice of a filing is coalesced.
--
-- c8 measured the fan-out: a report's notice is `by_system` with no actor, so
-- `push_quota_take` is exempt on both its conditions — the meter is keyed on the ACTOR, to
-- stop one user spamming others, and nothing counts pushes per RECIPIENT. Reports are the
-- first `by_system` writer a stranger can trigger: an unauthenticated filer with several
-- addresses steps around the intake meter and every live moderator's device buzzes per
-- filing, burying real alerts under generated ones. c8's second option, taken (my decision):
-- a moderator does not need a push per report, they need to know reports are waiting. One
-- notice per moderator per QUARTER HOUR, bounded by construction — the inbox row and its push
-- are one thing here (0160), so both are coalesced; the count is read in the queue (O2).

CREATE OR REPLACE FUNCTION trg_reports_tell_moderators()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT m.account_id, 'system', 'بلاغ جديد',
         'وردت بلاغات جديدة بانتظار المراجعة في قائمة البلاغات.', true
    FROM moderators m
   WHERE m.revoked_at IS NULL
     AND m.account_id IS DISTINCT FROM NEW.reporter_id
     -- Told already within the quarter hour: this filing rides that notice.
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                        AND n.title = 'بلاغ جديد' AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_reports_tell_moderators() IS
  'One «بلاغ جديد» notice per live moderator per quarter hour, never per filing (0290): a system notice has no actor, so the push meter cannot bound it; the coalescing does.';
