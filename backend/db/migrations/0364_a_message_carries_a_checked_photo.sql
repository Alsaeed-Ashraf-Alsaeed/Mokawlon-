-- Up Migration

-- 0364 — CHAT-PHOTOS (owner, 6 Nov 2026): a message carries one photograph the sender uploaded, J-3 as 0273 left it.
--
-- 0273 kept pictures out: `image_url` was the loader's https address, the API sent NULL, and the checked-upload version
-- was named there and left for its own batch: `chat_image` (0230's private `chat/<account>/` prefix), a
-- `messages.upload_id` the sweep must learn, and a signed GET. This is that batch, built the way E5 built a milestone's
-- evidence (0268, 0314):
--
--   * `messages.upload_id` records which upload, and `image_url` records the object KEY, as `plan_stage_photos.url`
--     does: a private object has no address until the API signs one. Keeping the key in `image_url` keeps every rule
--     already written on it true without restating any of them: the row's own CHECK (words or a picture),
--     `message_preview`'s «📷 صورة» on the thread list, and `push_message_job`'s body. NO READER SHOWS IT: core's reads
--     answer the API's own photo address for a row with an upload, never the column (chat.ts);
--   * one upload is one message: the unique index refuses a second, and the door names it `already_used` (a retry
--     after a lost answer — the first send landed);
--   * `message_send_photo(conversation, text, upload)` is the door, beside `message_send` and not an overload of it:
--     0273's signature is pinned by name in four suites and its grants, and a message without a picture is unchanged.
--     Both write through `message_post`, which nobody may call but the two doors, so the write, the outbox event and
--     the stream's notify have one copy;
--   * THE SWEEP'S GUARD GAINS ITS NINTH MEMBER: `uploads_hold` counts a message's upload (0296), and
--     `uploads_detached` names `messages` in a clause (0246's walk over every column referencing `uploads`).
--
-- A message is immutable (0140), so the foreign key has no action: an upload a message holds is never let go (held_by,
-- 0304), and the sweep never reaches it, so nothing deletes the row it names. Account deletion is a mark (0210).

ALTER TABLE messages ADD COLUMN upload_id uuid REFERENCES uploads;
-- One upload, one message; the child side of a foreign key is indexed (AGENTS.md), and this index is that index.
CREATE UNIQUE INDEX messages_upload ON messages (upload_id);
-- The reads ask whether a row has an upload; the app role reads the column (0190 hides `legacy_key` only), the
-- read-only role does not (0190 hides the words and the picture from it; an upload id leads to the picture).
GRANT SELECT (upload_id) ON messages TO mokawlon_app;

CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON messages
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');

-- The one writer. Called by the two doors as their owner; nobody holds EXECUTE.
CREATE FUNCTION message_post(p_conversation uuid, p_text text, p_image_url text, p_upload uuid,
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
  INSERT INTO messages (conversation_id, sender_id, text, image_url, upload_id)
  VALUES (p_conversation, me, text_, p_image_url, p_upload)
  RETURNING messages.id, messages.sent_at INTO id, sent_at;
  IF app_is_etl() THEN RETURN; END IF;
  other := CASE WHEN c.party_low = me THEN c.party_high ELSE c.party_low END;
  -- The worker buzzes the other side (`push_message_job` decides whether, when it runs).
  PERFORM outbox_emit('message.created', 'message', id::text, 'push:message:' || id::text,
                      jsonb_build_object('conversation', p_conversation, 'sender', me, 'to', other));
  -- The SSE hub (J7) listens on this and re-reads the row; ids only.
  PERFORM pg_notify('realtime', json_build_object('t', 'message', 'conv', p_conversation, 'id', id)::text);
END $$;
REVOKE ALL ON FUNCTION message_post(uuid, text, text, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- 0273's door, unchanged in what it does: it now writes through message_post.
CREATE OR REPLACE FUNCTION message_send(p_conversation uuid, p_text text, p_image_url text DEFAULT NULL,
                                        OUT id uuid, OUT sent_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Its own caller check, as every door the app may call has one (schema-audit's definer sweep): message_post checks
  -- again, and is nobody's to call.
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  -- No words is '' (0273's rule, message_post's too), said here as well: the door hands on what it was given, decided.
  SELECT p.id, p.sent_at INTO id, sent_at FROM message_post(p_conversation, coalesce(p_text, ''), p_image_url, NULL) p;
END $$;
-- A replace of a definer drops the app's EXECUTE (mokawlon_no_public_functions, batch 5e): restated.
REVOKE ALL ON FUNCTION message_send(uuid, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION message_send(uuid, text, text) TO mokawlon_app;

-- J5 with a photograph. The picture is checked after the thread (a thread that is not the caller's is 404 whatever
-- was sent with it) and before anything is written: the caller's own, a chat picture, finished, not let go; then not
-- in a message already. The upload row is locked first, so two sends of one upload queue on it and the second reads
-- the first's message; the unique index is the floor under that, named the same.
CREATE FUNCTION message_send_photo(p_conversation uuid, p_text text, p_upload uuid,
                                   OUT id uuid, OUT sent_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); key_ text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF p_upload IS NULL THEN
    RAISE EXCEPTION 'a message has words or a picture' USING ERRCODE = '22023', CONSTRAINT = 'message_required';
  END IF;
  IF p_conversation IS NULL
     OR NOT EXISTS (SELECT 1 FROM conversations c WHERE c.id = p_conversation AND me IN (c.party_low, c.party_high)) THEN
    RAISE EXCEPTION 'not a party to this conversation' USING ERRCODE = '42501', CONSTRAINT = 'conversation_party';
  END IF;
  SELECT u.object_key INTO key_ FROM uploads u
   WHERE u.id = p_upload AND u.account_id = me AND u.kind = 'chat_image'
     AND u.completed_at IS NOT NULL AND u.detached_at IS NULL
   FOR UPDATE;
  IF key_ IS NULL THEN
    RAISE EXCEPTION 'not a finished chat picture of the sender''s' USING ERRCODE = '23514', CONSTRAINT = 'unknown_photo';
  END IF;
  IF EXISTS (SELECT 1 FROM messages m WHERE m.upload_id = p_upload) THEN
    RAISE EXCEPTION 'that picture was sent already' USING ERRCODE = '23505', CONSTRAINT = 'already_used';
  END IF;
  BEGIN
    -- A picture alone is words '' (message_post's rule, said here too).
    SELECT p.id, p.sent_at INTO id, sent_at FROM message_post(p_conversation, coalesce(p_text, ''), key_, p_upload) p;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'that picture was sent already' USING ERRCODE = '23505', CONSTRAINT = 'already_used';
  END;
END $$;
REVOKE ALL ON FUNCTION message_send_photo(uuid, text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION message_send_photo(uuid, text, uuid) TO mokawlon_app;

-- THE GUARD IS A LIST (0238, README): ninth member. 0295's body otherwise, grants restated (a drop takes them).
DROP FUNCTION uploads_detached(integer);
CREATE FUNCTION uploads_detached(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, rungs boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- `rungs`: the row also owns its two smaller sizes' keys, beside the key it names (0295).
  RETURN QUERY
  SELECT u.id, u.object_key, u.medium_bytes IS NOT NULL FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM plan_stage_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM verification_documents d WHERE d.upload_id = u.id)   -- 0280
     AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.upload_id = u.id)                 -- 0364
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;
REVOKE ALL ON FUNCTION uploads_detached(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(integer) TO mokawlon_worker;
