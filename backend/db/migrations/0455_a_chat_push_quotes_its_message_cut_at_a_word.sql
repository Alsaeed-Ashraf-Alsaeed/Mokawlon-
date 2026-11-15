-- منصة مقاولون — 0455: a chat push quotes its message whole: past 120 code points it is cut at a word, with «…».
--
-- THE DEFECT. push_message_job (0273, restated by 0294) builds a chat message's push: the sender's name over the message,
-- cut with CASE WHEN length(m.text) > 120 THEN left(m.text, 120) || '...' ELSE m.text END, which stops at the 120th code
-- point wherever it falls, mid-word, then «...». 0454 moved every notice writer to notice_cut and named this one NOT HERE
-- (a push, not a notice), so a chat push was the last text a person reads that is cut through a word.
--
-- THE RULE. notice_cut(m.text, 120) (0454): 120 code points or fewer unchanged, with no mark; longer, cut back to the last
-- whole word if that keeps 60, else the hard cut (one long word); then the trailing whitespace and any separator or opening
-- mark left hanging go, and «…» (U+2026) marks the cut: 121 code points at most. A message with no words is still «📷 صورة».
-- notice_cut is the owner's alone to execute; this definer is the owner's, so it reaches it and its worker does not.
--
-- THE WRITER MOVED: push_message_job alone, restated from its installed definition (0294's statement) with that one counted
-- change. Its grants are restated as installed, because the bootstrap's event trigger strips EXECUTE on every CREATE OR
-- REPLACE of a definer: the worker alone. Its btrim stays as it was (0339's list names it).
-- Migration number = landing order: phone's overall stars, built beside it and not yet pushed, take 0456 (swapped by agreement).

CREATE OR REPLACE FUNCTION public.push_message_job(p_message uuid)
 RETURNS TABLE(recipient uuid, actor uuid, token text, platform device_platform, title text, body text, target_type text, target_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                  THEN notice_cut(m.text, 120)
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
END $function$;
REVOKE ALL ON FUNCTION push_message_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_message_job(uuid) TO mokawlon_worker;
