-- منصة مقاولون — closed chats, B2: a read-only chat takes no message.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 13 Nov 2026, first-hand: «1-no more messgaes when a lsiting is closed» (~17:35), and «the two people whoe agreed
-- can still contonue the chat even when closed» (~17:38). 0447 marks every chat about a closed property, good or project:
-- 'agreed' for the pair who agreed on it, 'readOnly' for everyone else who contacted it (conversations.closed_as). Until now
-- the mark was only drawn: both message doors still stored a message in a read-only chat and queued its push. The plan is
-- m2m3/chats-plan/PLAN.md §4.3 and §4.5 (race R-1), batch B2.
--
-- WHAT. The insert trigger, the enforcing layer for every message (0273), refuses a row in a read-only chat by the name
-- `advert_closed`, and J5 answers 409 `conflict` with reason `advert_closed`, beside 0443's `other_gone`. The photo door asks
-- the same right after its other_gone check, before the picture is looked at, as 0366 and 0443 did, so a bad picture in a
-- read-only chat is `advert_closed`, not `unknown_photo`. Each is 0443's body plus that ONE statement; the door's grants are
-- restated, since a replace of a definer drops them. Both parties of a read-only chat are refused, the advert's owner too:
-- the chat is read-only, not one side of it. 'agreed' is never refused, and neither is a people chat (a general chat, a
-- sponsored ad's), whose closed_as is NULL by 0447's conversations_people_never_close.
--
-- THE QUESTION IS A DEFINER, conversation_read_only, beside 0443's conversation_other_gone: a trigger runs as the role that
-- inserts, and no guard decides a refusal from a row its caller may not see (schema-audit). Only the owner may call it, and it
-- answers only a party of the conversation.
--
-- IT TAKES THE ROW FOR UPDATE, so a send and a close of the same chat queue on the conversation's row, in both orders (R-1).
-- A close marks the chat in advert_chats_sync's UPDATE of that row at COMMIT (0447), which conflicts with the lock. A sender
-- that holds the row first sends, and the close waits and marks the chat after the message. A close that holds the row first
-- makes the sender wait, and the sender then reads the committed mark and is refused.
-- FOR UPDATE, and not FOR NO KEY UPDATE as the plan wrote: it is message_post's own lock on this row (0364), the strongest a
-- send takes. The photo door asks before message_post runs, so its first lock on the row is the one it holds to the end. It
-- is never upgraded later while the picture's row is held (0440's lesson): FOR NO KEY UPDATE lets another session's KEY SHARE
-- through, which the upgrade would then wait for. The words door asks inside the insert, where message_post already holds
-- the row. The fanout's UPDATE (0140) comes after both.
--
-- THE ORDER a sender meets, as J3 reads it: not a party, or no such thread, 404 first; a blocked pair 403 `blocked`; the other
-- party gone 409 `other_gone`, so a chat both gone and closed says first what J3 draws («حساب غير موجود»); then
-- `advert_closed`; then, at the photo door, the picture.
--
-- READING IS NOT TOUCHED. Mark-read, J3, J4, J7 and the photo GET read a closed chat as before; the deal and rating doors are
-- other doors.
--
-- THE LOADER. History is not a send: the trigger's first line still returns for the ETL, so a closed chat's history loads.
--
-- COST. One primary-key read of the conversation each time it is asked, under the row lock a send takes anyway: once for words
-- (the trigger), twice for a picture (its door, then the trigger).

-- Up Migration

CREATE FUNCTION conversation_read_only(p_conversation uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v text;
BEGIN
  -- The row FOR UPDATE first (the header): a close of this chat that is still open is waited for, and its mark read once it
  -- commits. A caller who is not a party finds no row and locks nothing.
  SELECT c.closed_as INTO v FROM conversations c
   WHERE c.id = p_conversation AND app_account_id() IN (c.party_low, c.party_high)
   FOR UPDATE;
  -- Only 'readOnly' refuses: the pair who agreed keep writing, and an open chat or a people chat has none.
  RETURN coalesce(v = 'readOnly', false);
END $$;
COMMENT ON FUNCTION conversation_read_only(uuid) IS
  '0448: true when the conversation is read-only for its two parties (0447''s closed_as readOnly: its advert closed, and they are not the pair who agreed), asked by a party of it; false for the pair who agreed, an open chat, a people chat, and anyone not a party. Takes the row FOR UPDATE, message_post''s own lock, so a send and a close of the chat queue on it. Asked by trg_messages_insert and message_send_photo; the owner''s alone.';
REVOKE ALL ON FUNCTION conversation_read_only(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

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
  -- 0443: the other party has deleted their account, so the message would reach nobody. Asked after the block: a
  -- blocked pair is told what it was told before.
  IF conversation_other_gone(NEW.conversation_id) THEN
    RAISE EXCEPTION 'other_gone' USING ERRCODE = '42501', CONSTRAINT = 'other_gone';
  END IF;
  -- 0448: the chat closed with its advert and is read-only for this pair (0447's closed_as 'readOnly'; the pair who
  -- agreed, and a people chat, are never refused). Asked after other_gone: a chat both gone and closed says gone first.
  IF conversation_read_only(NEW.conversation_id) THEN
    RAISE EXCEPTION 'advert_closed' USING ERRCODE = '42501', CONSTRAINT = 'advert_closed';
  END IF;
  IF NEW.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a message is sent, not withdrawn' USING ERRCODE = '23514', CONSTRAINT = 'message_withdrawn';
  END IF;
  NEW.sent_at := now();
  RETURN NEW;
END $$;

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
  -- 0443: a thread whose other party has deleted their account is refused before the picture is looked at, as a
  -- blocked one is, so a bad picture there is `other_gone`, not `unknown_photo` (the trigger's check enforces it).
  IF conversation_other_gone(p_conversation) THEN
    RAISE EXCEPTION 'other_gone' USING ERRCODE = '42501', CONSTRAINT = 'other_gone';
  END IF;
  -- 0448: a read-only chat (its advert closed, and this is not the pair who agreed) is refused before the picture is
  -- looked at, as a gone one is, so a bad picture there is `advert_closed`, not `unknown_photo` (the trigger's check
  -- enforces it). The question takes the conversation's row FOR UPDATE, message_post's own lock, before the picture's.
  IF conversation_read_only(p_conversation) THEN
    RAISE EXCEPTION 'advert_closed' USING ERRCODE = '42501', CONSTRAINT = 'advert_closed';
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
