-- Up Migration

-- 0366 — REVIEW-CP (main2's own review of CHAT-PHOTOS, 00009ccc; the owner removed the site's reviewer on 6 Nov and
-- the implementer reviews its own features): a blocked pair's photo send is refused as blocked, first.
--
-- 0364's message_send_photo checked the thread, then the picture, then wrote, and the block was the insert trigger's
-- (trg_messages_insert) alone. So a blocked sender with a picture that does not pass was told `unknown_photo`, and
-- the site's room said «تعذر رفع الصورة» and kept the thread open, where every other send in a blocked pair is 403
-- `blocked` and ends the room. The block is now asked right after the thread, before the picture. 0364's body
-- otherwise, character for character; the grants restated (a replace of a definer drops them, batch 5e).

CREATE OR REPLACE FUNCTION message_send_photo(p_conversation uuid, p_text text, p_upload uuid,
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
  -- 0366: a blocked pair is refused before the picture is looked at, as the words door's row is (the insert trigger's
  -- own check, still the enforcing layer), so a bad picture in a blocked thread is `blocked`, not `unknown_photo`.
  IF conversation_blocked(p_conversation) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501', CONSTRAINT = 'blocked';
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
