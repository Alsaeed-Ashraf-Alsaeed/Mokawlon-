-- Up Migration

-- 0274 — batch 42 (J7, K3): the read-mark is heard by the stream.
--
-- The chat stream (J7) carries three events: `message` (0273's door already notifies),
-- `read` (this migration) and `snapshot`/`resync` (the hub's own). The read-mark's notify
-- is the third and last `pg_notify('realtime', …)` emitter beside `trg_notifications_emit`
-- (0160) and `message_send` (0273); 0259's pin lists all three by name and what each must
-- carry — this one writes no outbox row, because nobody is pushed for a read.
--
-- Ids only in the payload, and only WHO read and WHICH thread: the hub re-reads nothing
-- for a read event beyond the subscriber's own party check, so the payload carries what
-- the other side is allowed to know — that their thread was read — and nothing else.
-- Body otherwise 0140's / 0273's: same guard, same named raise, same recount.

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
  IF FOUND THEN
    PERFORM conversation_recount(p_conversation);
    -- Delivered on COMMIT only, like the two emitters before it (0259's pin).
    PERFORM pg_notify('realtime', json_build_object('t', 'read', 'conv', p_conversation, 'by', me)::text);
  END IF;
END $$;

-- The grant is restated, not assumed: CREATE OR REPLACE keeps the ACL, and the event
-- trigger revokes new definers from PUBLIC/ro/app — restating costs nothing and reads true.
REVOKE ALL ON FUNCTION conversation_mark_read(uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION conversation_mark_read(uuid) TO mokawlon_app;
