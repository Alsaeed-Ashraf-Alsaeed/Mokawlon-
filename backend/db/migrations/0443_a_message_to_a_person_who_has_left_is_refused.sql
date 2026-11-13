-- منصة مقاولون — 0443: a message to a person who has deleted their account is refused (the owner, 13 Nov 2026, item-12
-- answer 3, first-hand: «just in the chat write this account does not exist»).
--
-- WHY. 0442 tells a chat that its other party has left (`otherGone`), and the app then hides the composer (mokawlon-25,
-- 4593036f). The doors did not refuse: message_send and message_send_photo stored a message to a deleted account and
-- queued its push, so the site, an older build, or a room left open across the deletion could still send one. It reached
-- nobody: a deleted account reads nothing and is pushed nothing (push_message_job asks account_is_live).
--
-- WHAT. The insert trigger, the enforcing layer for every message (0273), refuses a row whose OTHER party's account is
-- deleted, by the name `other_gone`, and J5 answers 409 `conflict` with reason `other_gone` (the wire value agreed with
-- mokawlon-25, 13 Nov 2026). The photo door asks the same right after its block check, before the picture is looked at,
-- as 0366 did for a block. Each is its last body plus that ONE statement (0273's trigger, 0366's door); the door's grants
-- are restated, since a replace of a definer drops them. The message is the name, as `blocked`'s is: tests read the name.
--
-- THE QUESTION IS A DEFINER, conversation_other_gone, beside conversation_blocked (0150). A trigger runs as the role that
-- inserts, and a guard that reads accounts as a caller row security hides a row from would answer no and let the message
-- through (schema-audit: no guard decides a refusal from a table its caller may not see). Only the owner may call it: the
-- two doors are the owner's, and since 0273 nothing else inserts a message, so an insert by any other role fails closed. It
-- answers only to a party of the conversation, about the OTHER party.
--
-- THE ORDER, as J3 reads it. Not a party, or no such thread, is 404 first: a thread id cannot be walked. A blocked pair is
-- 403 `blocked` next, as before: J3 answers 404 for a blocked thread and never says otherGone there, so a person in a
-- blocked pair is not told that the other account was deleted. `other_gone` is answered exactly where J3 says otherGone:
-- an open thread whose other party has deleted their account. A suspended account is not gone (0442): a message to it is
-- stored, and push_message_job sends it no push while the suspension lasts.
--
-- A DELETION IN THE SAME MOMENT. A send that reads the other account before its deletion commits lands, as one sent a
-- second earlier would: the message is history in a thread that stays, and the deletion owes it nothing (it tells nobody
-- and erases nothing). So no lock is taken for it.
--
-- THE LOADER. History is not a send: the trigger's first line still returns for the ETL, so a migrated thread whose party
-- has since left still loads.
--
-- COST. Two primary-key reads each time it is asked: the conversation and the other party's account. A message in
-- words asks once (the trigger); a picture asks twice (its door, then the trigger), over the same two rows.
CREATE FUNCTION conversation_other_gone(p_conversation uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM conversations c JOIN accounts a
                    ON a.id = CASE WHEN c.party_low = app_account_id() THEN c.party_high ELSE c.party_low END
                  WHERE c.id = p_conversation
                    AND app_account_id() IN (c.party_low, c.party_high)
                    AND a.deleted_at IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION conversation_other_gone(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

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
