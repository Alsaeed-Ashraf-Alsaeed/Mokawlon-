-- Up Migration

-- 0273 — batch 40 (J1–J6): a thread is opened, a message is sent through a door, the other
-- side is buzzed, and every refusal is named.
--
-- 0140/0150 built the room: one thread per pair either way round, the sender's own name,
-- the party check, decision P's open refusal of a blocked pair, the server's clock, the
-- immutable record, the trigger-maintained preview and unread counters. Eleven raises across
-- four functions, none named — and the send was a direct INSERT the app held, which left
-- the push to nobody (Firebase's `onChatMessageCreated` buzzed the recipient; nothing here
-- did). Now:
--
--   * every raise is named. `blocked` is named `blocked` in both places it is raised —
--     `conversation_open` and `trg_messages_insert` — because 0150's tests match the exact
--     word and the gate reads an exact whole-message needle as that door's;
--   * `message_send(conversation, text, image_url)` is the door: derives the sender, refuses
--     by name — `message_required` (neither words nor a picture), `conversation_party` (not a
--     party and no such thread are ONE answer), and the trigger's `blocked` — writes the row
--     (the trigger stays as the second layer and keeps the clock), and then does what
--     Firebase's trigger did: emits `message.created` for the worker's push, with the
--     preview and the recipient in the payload, and `pg_notify('realtime')` for the SSE hub
--     (J7, next batch) with ids only;
--   * `push_message_job(message)` answers the worker the way `push_job` does for a
--     notification: the recipient's live devices, the sender's name as the title, the words
--     at 120 characters or «📷 صورة» as the body, `chat` as the target — and NOTHING when
--     the pair is blocked, the recipient is not live, or the thread has been read past it;
--   * the app's INSERT on `messages` is revoked: the door is the only writer. `app_write_surface`
--     says so.
--
-- A chat push writes no inbox row. Firebase never did — a conversation is its own inbox —
-- and the plan keeps it that way («chat pushes ride message.created»). So `push_message_job`
-- reads `messages`, not `notifications`, and the sixty-a-day ceiling is the worker's to
-- apply as it does for notifications.
--
-- Pictures in messages (J-3) are NOT here: `image_url` stays the loader's https address, the
-- API sends NULL, and the checked-upload version (`chat_image`, private `chat/` prefix, a
-- `messages.upload_id` the sweep guard must learn, a signed GET) is its own batch, like E5.

CREATE OR REPLACE FUNCTION conversation_open(p_other uuid, p_summary text DEFAULT '', p_request uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); lo uuid; hi uuid; found uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF p_other IS NULL OR p_other = me THEN
    RAISE EXCEPTION 'a conversation has two people in it' USING ERRCODE = '23514', CONSTRAINT = 'conversation_pair';
  END IF;
  -- The other party must be a live account; a thread with nobody is not a thread. One answer
  -- with a blocked pair? No: a block is refused openly (decision P), and a missing account
  -- is its own thing — a client that sends a stale id learns it.
  IF NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p_other AND a.deleted_at IS NULL) THEN
    -- Not «no such account»: an unnamed raise elsewhere says those words and its test matches
    -- them (the matcher gate).
    RAISE EXCEPTION 'the other party is not an account here' USING ERRCODE = '23503', CONSTRAINT = 'conversation_other';
  END IF;
  lo := least(me, p_other); hi := greatest(me, p_other);
  SELECT id INTO found FROM conversations WHERE party_low = lo AND party_high = hi;
  IF found IS NOT NULL THEN RETURN found; END IF;
  -- Both directions, on creation only (0150's argument, kept there).
  IF blocked_between(me, p_other) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501', CONSTRAINT = 'blocked';
  END IF;
  INSERT INTO conversations (party_low, party_high, project_summary, request_id)
  VALUES (lo, hi, left(coalesce(p_summary, ''), 200), p_request)
  ON CONFLICT (party_low, party_high) DO UPDATE SET party_low = EXCLUDED.party_low
  RETURNING id INTO found;
  RETURN found;
END $$;

CREATE OR REPLACE FUNCTION conversation_mark_read(p_conversation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL OR NOT conversation_has(p_conversation, me) THEN
    RAISE EXCEPTION 'not a party to this conversation' USING ERRCODE = '42501', CONSTRAINT = 'conversation_party';
  END IF;
  UPDATE conversations
     SET read_low_at  = CASE WHEN party_low  = me THEN now() ELSE read_low_at  END,
         read_high_at = CASE WHEN party_high = me THEN now() ELSE read_high_at END
   WHERE id = p_conversation
     AND ((party_low = me AND unread_low > 0) OR (party_high = me AND unread_high > 0));
  IF FOUND THEN PERFORM conversation_recount(p_conversation); END IF;
END $$;

CREATE OR REPLACE FUNCTION trg_messages_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a message is a record, not a working copy' USING ERRCODE = '42501', CONSTRAINT = 'message_record';
  END IF;
  IF (to_jsonb(NEW) - 'deleted_at') IS DISTINCT FROM (to_jsonb(OLD) - 'deleted_at') THEN
    RAISE EXCEPTION 'a message is not edited once it is sent' USING ERRCODE = '42501', CONSTRAINT = 'message_record';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_messages_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.sender_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a message is sent under the name of the person sending it'
      USING ERRCODE = '42501', CONSTRAINT = 'message_sender';
  END IF;
  IF NOT conversation_has(NEW.conversation_id, NEW.sender_id) THEN
    RAISE EXCEPTION 'not a party to this conversation' USING ERRCODE = '42501', CONSTRAINT = 'conversation_party';
  END IF;
  -- Decision P: refused openly, both directions, through the definer (0140's argument stays
  -- in 0140's body; only the names are new here).
  IF conversation_blocked(NEW.conversation_id) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501', CONSTRAINT = 'blocked';
  END IF;
  IF NEW.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a message is sent, not withdrawn' USING ERRCODE = '23514', CONSTRAINT = 'message_withdrawn';
  END IF;
  NEW.sent_at := now();
  RETURN NEW;
END $$;

CREATE FUNCTION message_send(p_conversation uuid, p_text text, p_image_url text DEFAULT NULL,
                             OUT id uuid, OUT sent_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); c conversations%ROWTYPE; text_ text; other uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  text_ := left(btrim(coalesce(p_text, '')), 4000);
  IF p_conversation IS NULL OR (text_ = '' AND p_image_url IS NULL) THEN
    RAISE EXCEPTION 'a message has words or a picture' USING ERRCODE = '22023', CONSTRAINT = 'message_required';
  END IF;
  -- Not a party and no such thread are ONE answer: a thread id cannot be walked.
  SELECT * INTO c FROM conversations WHERE conversations.id = p_conversation AND me IN (party_low, party_high) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a party to this conversation' USING ERRCODE = '42501', CONSTRAINT = 'conversation_party';
  END IF;
  -- The row goes through the trigger, which is the second layer: sender, party, block, clock.
  INSERT INTO messages (conversation_id, sender_id, text, image_url)
  VALUES (p_conversation, me, text_, p_image_url)
  RETURNING messages.id, messages.sent_at INTO id, sent_at;
  IF app_is_etl() THEN RETURN; END IF;
  other := CASE WHEN c.party_low = me THEN c.party_high ELSE c.party_low END;
  -- The worker buzzes the other side (`push_message_job` decides whether, when it runs).
  PERFORM outbox_emit('message.created', 'message', id::text, 'push:message:' || id::text,
                      jsonb_build_object('conversation', p_conversation, 'sender', me, 'to', other));
  -- The SSE hub (J7) listens on this and re-reads the row; ids only.
  PERFORM pg_notify('realtime', json_build_object('t', 'message', 'conv', p_conversation, 'id', id)::text);
END $$;

-- The worker's question about one message, answered the way `push_job` answers about one
-- notification: nothing at all when there is nothing to send.
CREATE FUNCTION push_message_job(p_message uuid)
RETURNS TABLE (recipient uuid, actor uuid, token text, platform device_platform, title text, body text, target_type text, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m messages%ROWTYPE; c conversations%ROWTYPE; to_ uuid; sender_name text; preview text;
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
  RETURN QUERY
  SELECT to_, m.sender_id, t.token, t.platform, sender_name, preview, 'chat'::text, c.id
    FROM push_tokens t
   WHERE t.account_id = to_ AND t.dead_at IS NULL
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;

-- Carried here because 0272 is applied and checksum-locked (c8, batch 39): the criteria cache
-- guard is safe rather than lossy because the refresh is DELETE + INSERT … SELECT over ALL of
-- the subject's live reviews — a customer rated before they became a contractor is recovered
-- into the cache by the first review after (measured: n=2, blended averages).
COMMENT ON FUNCTION trg_review_criteria_touch() IS
  'Refreshes contractor_criteria_avg for the review''s subject, only when the subject has a contractor '
  'profile (0272). The refresh recomputes from ALL the subject''s live reviews, so a review written while '
  'they had no profile is recovered into the cache by the first review after they get one — the '
  'property that makes the early return safe rather than lossy (measured by mokawlon-c8).';

-- THE DOOR IS THE ONLY WRITER.
REVOKE INSERT ON messages FROM mokawlon_app;
UPDATE app_write_surface
   SET ins = false,
       why = 'a message is sent through message_send (0273), which also queues the other side''s push; the trigger stays as the second layer'
 WHERE table_name = 'messages';

REVOKE ALL ON FUNCTION message_send(uuid, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION message_send(uuid, text, text) TO mokawlon_app;
REVOKE ALL ON FUNCTION push_message_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_message_job(uuid) TO mokawlon_worker;
-- Restated after the replaces (batch 5e).
REVOKE ALL ON FUNCTION conversation_open(uuid, text, uuid), conversation_mark_read(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION conversation_open(uuid, text, uuid), conversation_mark_read(uuid) TO mokawlon_app;
