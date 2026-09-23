-- منصة مقاولون — a push goes only where a sign-in still lives.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch 56b (mokawlon-bd; agreed with mokawlon-b3 in its disclosure lane).
--
-- `push_job` (0229) and `push_message_job` (0273) sent to an account's newest twenty live
-- device tokens and never asked whether the sign-in that filed each one was still alive. A6,
-- "sign out of all devices", is the lost-phone remedy — and the lost phone went on showing the
-- account's notifications on its lock screen: chat previews, offers, names. So did a sign-in
-- ended for REUSE (the theft refresh rotation detects) and one past its ninety days.
--
-- A row now says what filed it, and the CHECK below makes it say exactly one thing:
--
--   * a SIGN-IN — `family_id`, recorded by `push_token_register` from the caller's own session.
--     Pushed to only while that family has a live head. Whatever ended the family — a sign-out,
--     A6, reuse, a suspension's revocation, the ninety days — ended the pushes, with no trigger
--     to remember: a new way of ending a sign-in is covered by ending it.
--
--   * the FIRESTORE-ERA app — `legacy`, loaded by the ETL (`*/fcmTokens`). Nothing on this side
--     ever signed that device in. Owner, 23 Sep 2026: such a device keeps receiving notifications
--     for THIRTY DAYS after switch day and then stops, so people hear about new requests and
--     messages while they update and sign in again. Switch day is `app_config` `legacyPush`
--     `{"from": <timestamptz>}`, set by the switch-day runbook. ABSENT OR MALFORMED, no legacy row
--     is pushed: the window fails closed, and a bad value cannot stop the pushes of a single
--     signed-in device — the family rows never read it. A6 retires them at once, not at the end
--     of the window. The same device re-filing through V1 becomes a sign-in's row.
--
-- Owner, 23 Sep 2026, too: a sign-in whose ninety days are over gets NO pushes until the person
-- signs in again. The head check carries `expires_at > now()`, so the answer does not wait for
-- the worker's sweep that marks the rows.

-- Up Migration

ALTER TABLE push_tokens ADD COLUMN family_id uuid, ADD COLUMN legacy boolean;
-- Every row that exists when this runs was filed by a door that recorded no sign-in, which is
-- the kind the ETL loads. (No database box exists yet; this is for a container built before.)
UPDATE push_tokens SET legacy = true;
ALTER TABLE push_tokens ALTER COLUMN legacy SET NOT NULL;
-- No default, on purpose: every writer states which kind it files — the door `false` with a
-- family, the loader `true` without one. A writer that forgets is refused, not decided for.
ALTER TABLE push_tokens ADD CONSTRAINT push_tokens_filed_by CHECK (legacy = (family_id IS NULL));
COMMENT ON COLUMN push_tokens.family_id IS
  'The sign-in (sessions.family_id) that filed this device through push_token_register; pushed to only while that family has a live head (0294). NULL exactly when legacy.';
COMMENT ON COLUMN push_tokens.legacy IS
  'Filed by the Firestore-era app and loaded by the ETL: pushed to for thirty days after app_config legacyPush.from (owner, 23 Sep 2026), retired by A6, and replaced by a family row when the device re-files through V1 (0294).';
-- Analytics holds column grants on this table (0160 hides `token`), and a new column on a
-- column-granted table is ungranted until named. `legacy` is a count it can use; `family_id`
-- links a device to a sign-in and is withheld, as `sessions` is (0020).
GRANT SELECT (legacy) ON push_tokens TO mokawlon_ro;

-- The live head of a sign-in, read by `push_token_deliverable` once per device per push. A
-- rotated row carries `replaced_by`, so a family's history — a row per refresh, hundreds over
-- ninety days — is not in this index, and an ended family has no entry at all.
CREATE INDEX sessions_family_head ON sessions (family_id)
  WHERE revoked_at IS NULL AND replaced_by IS NULL;

-- The end of the legacy window, or NULL when there is none to read. A value that is not a time
-- (a typo on switch day) is NULL too — a data exception here would fail every push job, family
-- rows included, which is the one outcome a malformed setting must not have.
CREATE FUNCTION push_legacy_until() RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE raw text;
BEGIN
  SELECT value->>'from' INTO raw FROM app_config WHERE key = 'legacyPush';
  IF raw IS NULL THEN RETURN NULL; END IF;
  -- Owner, 23 Sep 2026: thirty days after switch day.
  RETURN raw::timestamptz + interval '30 days';
EXCEPTION WHEN data_exception THEN
  RETURN NULL;
END $$;

-- Whether one device may be pushed to — the ONE definition both senders call, so the rule
-- cannot drift between them (the 55a lesson: a decision read in two places lives in one). It
-- runs once per device of the recipient, as the owner, inside the definer senders. It is NOT
-- inlined into their plans: Postgres folds a scalar SQL function in only when its body has no
-- sub-select, and this one is an EXISTS — so its head probe is measured on its own, through
-- `sessions_family_head`. Nobody else calls it.
CREATE FUNCTION push_token_deliverable(p_legacy boolean, p_family uuid, p_legacy_until timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN p_legacy THEN coalesce(now() < p_legacy_until, false)
              ELSE EXISTS (SELECT 1 FROM public.sessions s
                            WHERE s.family_id = p_family
                              AND s.revoked_at IS NULL AND s.replaced_by IS NULL
                              AND s.expires_at > now())
         END
$$;
REVOKE ALL ON FUNCTION push_token_deliverable(boolean, uuid, timestamptz)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- V1: the device is filed under the caller's own sign-in. No session, nothing filed — a row
-- without a family would be a legacy row, pushed by a window this door has no business opening.
CREATE OR REPLACE FUNCTION push_token_register(p_token text, p_platform device_platform)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); fam uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  SELECT s.family_id INTO fam FROM sessions s WHERE s.id = app_session_id() AND s.account_id = me;
  IF fam IS NULL THEN
    RAISE EXCEPTION 'session_invalid: a device is filed under a sign-in of your own'
      USING ERRCODE = '42501', CONSTRAINT = 'push_token_sign_in';
  END IF;
  INSERT INTO push_tokens (token, account_id, platform, family_id, legacy)
  VALUES (p_token, me, p_platform, fam, false)
  ON CONFLICT (token) DO UPDATE
    SET account_id = me, platform = p_platform, family_id = fam, legacy = false,
        updated_at = now(), dead_at = NULL, dead_reason = NULL;

  DELETE FROM push_tokens
   WHERE account_id = me
     AND token NOT IN (SELECT token FROM push_tokens
                        WHERE account_id = me ORDER BY updated_at DESC LIMIT 20);
END $$;
-- CREATE OR REPLACE fires the event trigger, which takes a definer's grants back (bootstrap.sql).
GRANT EXECUTE ON FUNCTION push_token_register(text, device_platform) TO mokawlon_app;

CREATE OR REPLACE FUNCTION push_job(p_notification uuid)
RETURNS TABLE (recipient uuid, actor uuid, by_system boolean, token text, platform device_platform,
               title text, body text, target_type notification_target, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n notifications%ROWTYPE; legacy_until timestamptz;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'a push answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_notification IS NULL THEN
    RAISE EXCEPTION 'a notification id is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO n FROM notifications WHERE id = p_notification;
  -- Gone, or read before the queue reached it: nothing to send, and not an error.
  IF NOT FOUND OR n.read THEN RETURN; END IF;
  IF NOT account_is_live(n.account_id) THEN RETURN; END IF;
  -- The block, which fails closed inside `push_allowed`.
  IF NOT push_allowed(n.actor_id, n.account_id) THEN RETURN; END IF;
  -- The ceiling is NOT taken here (0229): the worker takes it when a push is about to go.
  legacy_until := push_legacy_until();
  RETURN QUERY
  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id
    FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL
     -- Only where a sign-in still lives, or inside the legacy window (0294).
     AND push_token_deliverable(t.legacy, t.family_id, legacy_until)
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;

CREATE OR REPLACE FUNCTION push_message_job(p_message uuid)
RETURNS TABLE (recipient uuid, actor uuid, token text, platform device_platform, title text, body text, target_type text, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m messages%ROWTYPE; c conversations%ROWTYPE; to_ uuid; sender_name text; preview text;
        legacy_until timestamptz;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'a push answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_message IS NULL THEN
    RAISE EXCEPTION 'a message id is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO m FROM messages WHERE messages.id = p_message AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO c FROM conversations WHERE conversations.id = m.conversation_id;
  IF NOT FOUND THEN RETURN; END IF;
  to_ := CASE WHEN c.party_low = m.sender_id THEN c.party_high ELSE c.party_low END;
  -- Already read past it: the buzz would announce something they have seen.
  IF (to_ = c.party_low AND c.read_low_at >= m.sent_at) OR (to_ = c.party_high AND c.read_high_at >= m.sent_at) THEN RETURN; END IF;
  IF NOT account_is_live(to_) THEN RETURN; END IF;
  IF NOT push_allowed(m.sender_id, to_) THEN RETURN; END IF;
  SELECT coalesce(nullif(btrim(a.name), ''), 'رسالة جديدة') INTO sender_name FROM accounts a WHERE a.id = m.sender_id;
  -- `onChatMessageCreated`'s body: the words at 120, or the glyph.
  preview := CASE WHEN btrim(coalesce(m.text, '')) <> ''
                  THEN CASE WHEN length(m.text) > 120 THEN left(m.text, 120) || '...' ELSE m.text END
                  ELSE '📷 صورة' END;
  legacy_until := push_legacy_until();
  RETURN QUERY
  SELECT to_, m.sender_id, t.token, t.platform, sender_name, preview, 'chat'::text, c.id
    FROM push_tokens t
   WHERE t.account_id = to_ AND t.dead_at IS NULL
     -- Only where a sign-in still lives, or inside the legacy window (0294).
     AND push_token_deliverable(t.legacy, t.family_id, legacy_until)
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;
GRANT EXECUTE ON FUNCTION push_message_job(uuid) TO mokawlon_worker;

-- A6: every sign-in includes the Firestore-era ones. The families need nothing more — ending
-- them ended their devices' pushes — but a legacy row has no family to end, so this account's
-- are retired here, now, rather than at the end of their window.
CREATE OR REPLACE FUNCTION session_logout_all() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sessions f
                  WHERE f.id = app_session_id() AND f.account_id = app_account_id()
                    AND f.revoked_at IS NULL AND f.expires_at > now()) THEN
    RAISE EXCEPTION 'signing out everywhere needs a live session of your own'
      USING ERRCODE = '42501';
  END IF;
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'logout_all'
   WHERE s.account_id = app_account_id() AND s.revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM push_tokens WHERE account_id = app_account_id() AND legacy;
  RETURN n;
END $$;
GRANT EXECUTE ON FUNCTION session_logout_all() TO mokawlon_app;
