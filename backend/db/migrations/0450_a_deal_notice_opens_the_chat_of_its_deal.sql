-- منصة مقاولون — a deal's notice opens its chat, step 2 of 2: every notice about a deal names the chat the deal is in.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation , fo
-- example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat and so on», and
-- «every notifcation should redirect to the exact location».
--
-- WHAT A TAP OPENED, AND OPENS NOW. Each notice below opened the chats page (`opens` myChats, or myClosedChats for a close) or, for
-- an answer, the advert (target property or listing). Each now names the chat: `target_type` 'chat' (0449), `target_id` the
-- conversation, `opens` NULL (notifications_check1's content arm, as a property's or a project's notice):
--   the proposal, to the person named: «هل أخذت هذا العقار؟», «هل أخذت هذه السلعة؟» (property_deal_propose, listing_deal_propose);
--   its withdrawal, to the person named: «سحب صاحب الإعلان طلب التأكيد» (property_deal_withdraw, listing_deal_withdraw);
--   its answer, to the publisher: «تأكيد أخذ عقارك/سلعتك», «لم يتم تأكيد أخذ العقار/السلعة» (property_deal_answer, listing_deal_answer);
--   its void, the advert having left the board, to the person named: «أُلغي طلب التأكيد» (trg_properties_void_deals, trg_listings_void_deals);
--   the reply to a rating of the deal, to the rater: «رد على تقييمك» (property_review_reply, listing_review_reply);
--   a chat closed or reopened with its advert, to the one who contacted it: «تم إغلاق …», «أُعيد فتح …» (advert_chats_sync).
--
-- WHICH CHAT. A deal names no chat (0396, 0413): it is about an advert, between its owner and the person named. Its chat is the one
-- the chat strip, the deal banner and «عقاراتي»'s link already show it in, core's `dealThreadSql` (chat.ts, 0436), written once more
-- here as `deal_conversation`, the same rule in the same order: the pair's chat ABOUT THAT ADVERT; else their oldest general or
-- project chat (advert_kind NULL or 'request'); else their oldest chat of any kind; created_at, then id. So a tap lands on the strip
-- the notice is about, not merely on the chat the proposal was sent from. A rating's reply opens the chat of the deal rated: the
-- rating carries its advert and its two people, held to the deal's by property_reviews_deal_parties (listing_reviews the same). The
-- sync names the chat it has just closed or reopened, the row its UPDATE changed, which exists by construction: no rule, no fallback.
--
-- THE FALLBACK. A pair with no chat at all keeps EXACTLY the target the notice had: the chats page, or the advert for an answer. No
-- door makes such a deal (a proposal is made from a chat of the pair, and no door deletes a chat), but a deal written by hand or by a
-- seed can be one, and the proposal's own read finds none if the chat it was sent from is deleted while it runs (a repair; this
-- file's test makes one). A notice must never lose its link, nor its door raise on notifications_check1 (a 'chat' target, no id).
--
-- THE RECEIVER IS A PARTY OF THE CHAT NAMED: each notice goes to one of the deal's two people, or, the sync's, to a party of the
-- changed chat. K1, K3 and the worker's push pass the target through untouched (core's notifications.ts, api's worker.ts): the push's
-- data is {targetType: 'chat', targetId: the conversation, type: the notice's}, the shape of a chat message's push but for its type.
--
-- EVERYTHING ELSE AS INSTALLED. Each writer is its last migration's statement with counted changes (0301's method, file against file,
-- in this file's test): a variable and one `deal_conversation` read before the insert (in the void triggers, in the UPDATE's
-- RETURNING; in the sync, the changed row's id), and the target columns. Locks, checks, words, recipients, dedupe and order are
-- untouched, and so is ETL mode, which still tells nobody. The bootstrap's event trigger strips EXECUTE on every CREATE OR REPLACE of
-- a definer, so the eight doors' grants are restated (the app's, nobody else's); the three on the trigger side are granted to nobody,
-- as installed. CREATE OR REPLACE keeps the function comments; the three that named the old target (the two void triggers and the
-- sync) are restated with that clause changed and nothing else.
--
-- COST. One probe of `conversations_pair_advert` by its leading pair (a pair has few chats) per notice, and per proposal a void
-- ends, told or not; nothing else read. Measured: 79,185 chats over 2,000 accounts, ANALYZEd, the rule's query in both its custom
-- and its generic plan is one Index Scan of conversations_pair_advert on both columns, 4 buffers, then a sort of the pair's chats.
--
-- NOT HERE. account_delete's «أُلغي طلب التأكيد», contractor_contacted, and the account and project notices with no target: a later
-- batch. The app half, opening a 'chat' notice from the inbox and the tray: general's other agent. The site: phase 2, untouched; its
-- inbox draws a 'chat' notice with no link until then (apiNotificationHref's default).

-- Up Migration

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The rule: the chat a deal is shown in
-- ---------------------------------------------------------------------------------------------------------------------------------
-- Not a definer, as advert_closure (0447): reached only from the doors, the void triggers and their kin, all definers owned by the
-- owner, so it reads every chat of the pair, as either party's row security would (conversations_party shows a party all of the
-- pair's chats, a block's closed ones included, as dealThreadSql reads them); no other role may execute it. The pair in either order.
CREATE FUNCTION deal_conversation(p_owner uuid, p_taker uuid, p_kind text, p_advert uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT c.id FROM conversations c
   WHERE c.party_low = least(p_owner, p_taker) AND c.party_high = greatest(p_owner, p_taker)
   ORDER BY (c.advert_kind IS NOT DISTINCT FROM p_kind AND c.advert_id IS NOT DISTINCT FROM p_advert) DESC,
            (c.advert_kind IS NULL OR c.advert_kind = 'request') DESC,
            c.created_at, c.id
   LIMIT 1
$$;
COMMENT ON FUNCTION deal_conversation(uuid, uuid, text, uuid) IS
  '0450: the chat a deal is shown in, core''s dealThreadSql (chat.ts) in SQL: the pair''s chat about this advert; else their oldest general or project chat; else their oldest chat; NULL when the pair has none. Where a deal''s notice opens. Called by the deal and rating doors and the void triggers.';
REVOKE ALL ON FUNCTION deal_conversation(uuid, uuid, text, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The writers, each as installed but for where its notice opens
-- ---------------------------------------------------------------------------------------------------------------------------------

-- property_deal_propose: 0445's statement; the proposal opens the deal's chat
CREATE OR REPLACE FUNCTION property_deal_propose(p_property uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); p properties%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_id := NULL;
  -- The ad's row first, and locked: a proposal, an answer, a withdrawal and the owner's edit of the ad queue here.
  SELECT * INTO p FROM properties WHERE id = p_property FOR UPDATE;
  IF NOT FOUND OR p.owner_id <> me THEN outcome := 'unknown'; RETURN; END IF;
  SELECT c.party_low, c.party_high INTO lo, hi FROM conversations c WHERE c.id = p_thread;
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  taker := CASE WHEN lo = me THEN hi ELSE lo END;
  -- ONE ANSWER for "never contacted THIS ad": a person named without a contact row is a stranger the owner cannot pick.
  -- `a.owner_id = me` BINDS the contact to the CALLER as well, so this guard holds ALONE, beside the owner test above (a stranger
  -- holding a thread with a person who did contact the ad would otherwise pass this and close someone else's ad if that test went).
  IF NOT EXISTS (SELECT 1 FROM advert_contacts a
                  WHERE a.kind = 'property' AND a.advert_id = p_property AND a.owner_id = me AND a.other_id = taker) THEN
    outcome := 'unknown'; RETURN;
  END IF;
  IF p.offer_group = 'wanted' THEN outcome := 'wanted'; RETURN; END IF;
  -- The live set is the VIEW'S, read here and never restated ('reserved' is in it, 0207).
  IF NOT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p_property) THEN outcome := 'not_live'; RETURN; END IF;
  -- 0440: the person named's account row FOR SHARE before they are read as live. A deletion or a suspension of that account that
  -- is still open holds the row FOR NO KEY UPDATE (0412), which SHARE waits for, so the line below reads what it decided, never the
  -- row before it. Without this, a proposal made in that moment named an account that had left and stayed open (0435's window).
  -- A notice to this person (KEY SHARE) does not wait for this lock, nor does another proposal naming them (SHARE beside SHARE).
  PERFORM 1 FROM accounts WHERE id = taker FOR SHARE;
  IF NOT account_is_live(taker) THEN outcome := 'taker_gone'; RETURN; END IF;
  IF blocked_between(me, taker) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM property_deals d WHERE d.property_id = p_property AND d.state = 'proposed') THEN
    outcome := 'already_proposed'; RETURN;
  END IF;
  -- 0445: a «لا» no longer bars asking the same person again (owner, 13 Nov 2026: a refusal may be a mistake). What bounds
  -- asking again is the meters below: three a day to one person, whatever they answered.
  -- The meters LAST: a refusal above spent nothing. The pair's first (it is the tighter), then the owner's.
  IF NOT rate_limit_take('deal_propose_pair', me::text || ':' || taker::text, NULL, NULL, 3) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  IF NOT rate_limit_take('deal_propose', me::text, 10, interval '1 hour', 30) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  v_title := left(coalesce(nullif(app_trim(p.title), ''), 'عقارك'), 80);
  INSERT INTO property_deals (property_id, owner_id, taker_id, property_title)
  VALUES (p_property, me, taker, v_title) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'property', p_property);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذا العقار؟',
          'يفيد صاحب «' || left(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $$;
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- listing_deal_propose: 0445's statement; the proposal opens the deal's chat
CREATE OR REPLACE FUNCTION listing_deal_propose(p_listing uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); l listings%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_id := NULL;
  SELECT c.party_low, c.party_high INTO lo, hi FROM conversations c WHERE c.id = p_thread;
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  taker := CASE WHEN lo = me THEN hi ELSE lo END;
  -- ACCOUNTS FIRST: the person told below, then the listing's row (the lock order of every door here).
  -- 0440: FOR SHARE, not FOR KEY SHARE. A deletion or a suspension of that account that is still open holds the row FOR NO KEY
  -- UPDATE (0412), which SHARE waits for and KEY SHARE did not, so every read below sees what it decided, never the row before it.
  -- Without this, a proposal made in that moment named an account that had left and stayed open (0435's window). The door waits
  -- here holding nothing else. A notice to this person (KEY SHARE) does not wait for this lock, nor does another proposal naming them
  -- (SHARE beside SHARE).
  PERFORM 1 FROM accounts WHERE id = taker FOR SHARE;
  SELECT * INTO l FROM listings WHERE id = p_listing FOR UPDATE;
  IF NOT FOUND OR l.owner_id <> me THEN outcome := 'unknown'; RETURN; END IF;
  -- ONE ANSWER for "never contacted THIS listing", bound to the CALLER as the owner of the contact (0396's reasoning).
  IF NOT EXISTS (SELECT 1 FROM advert_contacts a
                  WHERE a.kind = 'listing' AND a.advert_id = p_listing AND a.owner_id = me AND a.other_id = taker) THEN
    outcome := 'unknown'; RETURN;
  END IF;
  IF l.offer_group = 'wanted' THEN outcome := 'wanted'; RETURN; END IF;
  -- The live set is the VIEW'S, read here and never restated ('reserved' is in it).
  IF NOT EXISTS (SELECT 1 FROM listings_live v WHERE v.id = p_listing) THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(taker) THEN outcome := 'taker_gone'; RETURN; END IF;
  IF blocked_between(me, taker) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.state = 'proposed') THEN
    outcome := 'already_proposed'; RETURN;
  END IF;
  -- 0445: a «لا» no longer bars asking the same person again (owner, 13 Nov 2026: a refusal may be a mistake). What bounds
  -- asking again is the meters below: three a day to one person, whatever they answered.
  -- The meters LAST, and the property's own: a publisher's deal questions are counted together, whatever the advert.
  IF NOT rate_limit_take('deal_propose_pair', me::text || ':' || taker::text, NULL, NULL, 3) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  IF NOT rate_limit_take('deal_propose', me::text, 10, interval '1 hour', 30) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  v_title := left(coalesce(nullif(app_trim(l.title), ''), 'سلعتك'), 80);
  INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title)
  VALUES (p_listing, me, taker, v_title) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'listing', p_listing);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذه السلعة؟',
          'يفيد صاحب «' || left(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $$;
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid) TO mokawlon_app;

-- property_deal_withdraw: 0396's statement; the withdrawal opens the deal's chat
CREATE OR REPLACE FUNCTION property_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  SELECT x.property_id INTO v_property FROM property_deals x WHERE x.id = p_deal AND x.owner_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  UPDATE property_deals SET state = 'withdrawn', answered_at = now() WHERE id = d.id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (d.taker_id, 'system', 'سحب صاحب الإعلان طلب التأكيد',
          'لم يعد مطلوبًا منك تأكيد أخذ «' || left(d.property_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION property_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_withdraw(uuid) TO mokawlon_app;

-- listing_deal_withdraw: 0413's statement; the withdrawal opens the deal's chat
CREATE OR REPLACE FUNCTION listing_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_taker uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  SELECT x.listing_id, x.taker_id INTO v_listing, v_taker FROM listing_deals x WHERE x.id = p_deal AND x.owner_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_taker FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  UPDATE listing_deals SET state = 'withdrawn', answered_at = now() WHERE id = d.id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (d.taker_id, 'system', 'سحب صاحب الإعلان طلب التأكيد',
          'لم يعد مطلوبًا منك تأكيد أخذ «' || left(d.listing_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION listing_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_withdraw(uuid) TO mokawlon_app;

-- property_deal_answer: 0406's statement; both answers open the deal's chat
CREATE OR REPLACE FUNCTION property_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id, x.owner_id INTO v_property, v_owner FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST, then the ad's row, then the deal's. What this door writes below notices the OWNER, and that insert takes the
  -- owner's account row FOR KEY SHARE; the owner's own deletion (account_delete, 0398) takes `accounts` first and then touches their
  -- ads. A door that held the ad's row while it waited for the account's row met that deletion head-on (40P01, one of the two
  -- killed; measured three runs of three by general's probe, 12 Nov 2026). Taking the account's row first makes the two queue.
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  IF blocked_between(me, d.owner_id) THEN outcome := 'blocked'; RETURN; END IF;
  -- A dead ad can never be confirmed. An ad that left BY TIME changed no row, so no trigger voided this: do it here.
  IF NOT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = d.property_id) THEN
    UPDATE property_deals SET state = 'voided', answered_at = now() WHERE id = d.id;
    deal_state := 'voided'; outcome := 'voided'; RETURN;
  END IF;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id);
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the close below, finds nothing open to void.
    UPDATE property_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE properties SET deal_status = 'closed' WHERE id = d.property_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ عقارك',
            'أُغلق إعلان «' || left(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            CASE WHEN v_chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(v_chat, d.property_id), me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE property_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ العقار',
            'رفض الطرف الآخر تأكيد أخذ «' || left(d.property_title, 40) || '». لم يُغلق الإعلان.',
            CASE WHEN v_chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(v_chat, d.property_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $$;
REVOKE ALL ON FUNCTION property_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_answer(uuid, boolean) TO mokawlon_app;

-- listing_deal_answer: 0413's statement; both answers open the deal's chat
CREATE OR REPLACE FUNCTION listing_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  SELECT x.listing_id, x.owner_id INTO v_listing, v_owner FROM listing_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  IF blocked_between(me, d.owner_id) THEN outcome := 'blocked'; RETURN; END IF;
  -- A dead listing can never be confirmed. One that left BY TIME changed no row, so no trigger voided this: do it here.
  IF NOT EXISTS (SELECT 1 FROM listings_live v WHERE v.id = d.listing_id) THEN
    UPDATE listing_deals SET state = 'voided', answered_at = now() WHERE id = d.id;
    deal_state := 'voided'; outcome := 'voided'; RETURN;
  END IF;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id);
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the sale below, finds nothing open to void.
    UPDATE listing_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE listings SET deal_status = 'sold' WHERE id = d.listing_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',
            'أُغلق إعلان «' || left(d.listing_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE listing_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ السلعة',
            'رفض الطرف الآخر تأكيد أخذ «' || left(d.listing_title, 40) || '». لم يُغلق الإعلان.',
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $$;
REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;

-- trg_properties_void_deals: 0434's statement; the void opens the deal's chat
CREATE OR REPLACE FUNCTION trg_properties_void_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- 0450: the tap opens the chat each deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  WITH voided AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE property_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat
  )
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         'لم يعد مطلوبًا منك تأكيد أخذ «' || left(v.property_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,
         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_properties_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- trg_listings_void_deals: 0434's statement; the void opens the deal's chat
CREATE OR REPLACE FUNCTION trg_listings_void_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- 0450: the tap opens the chat each deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  WITH voided AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE listing_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat
  )
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         'لم يعد مطلوبًا منك تأكيد أخذ «' || left(v.listing_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,
         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_listings_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- property_review_reply: 0402's statement; the reply opens the chat of the deal rated
CREATE OR REPLACE FUNCTION property_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r property_reviews%ROWTYPE; v_text text; v_name text; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  replied := NULL;
  IF p_review IS NULL THEN
    RAISE EXCEPTION 'a reply names the rating' USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  v_text := left(coalesce(app_trim(p_reply), ''), 400);
  IF v_text = '' THEN outcome := 'blank'; RETURN; END IF;
  SELECT * INTO r FROM property_reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF r.subject_id <> me THEN outcome := 'not_the_subject'; RETURN; END IF;
  IF r.reply IS NOT NULL THEN outcome := 'already_replied'; RETURN; END IF;
  UPDATE property_reviews SET reply = v_text, replied_at = now() WHERE id = p_review RETURNING replied_at INTO replied;
  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;
  -- 0450: the tap opens the chat the deal rated is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(r.subject_id, r.rater_id, 'property', r.property_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          left(v_name, 40) || ': ' || CASE WHEN length(v_text) > 60 THEN left(v_text, 60) || '...' ELSE v_text END,
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'replied';
END $$;
REVOKE ALL ON FUNCTION property_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_reply(uuid, text) TO mokawlon_app;

-- listing_review_reply: 0413's statement; the reply opens the chat of the deal rated
CREATE OR REPLACE FUNCTION listing_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r listing_reviews%ROWTYPE; v_text text; v_name text; v_rater uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  replied := NULL;
  IF p_review IS NULL THEN
    RAISE EXCEPTION 'a reply names the rating' USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  v_text := left(coalesce(app_trim(p_reply), ''), 400);
  IF v_text = '' THEN outcome := 'blank'; RETURN; END IF;
  SELECT x.rater_id INTO v_rater FROM listing_reviews x WHERE x.id = p_review AND x.deleted_at IS NULL;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST: the rater told below, then the rating's row.
  PERFORM 1 FROM accounts WHERE id = v_rater FOR KEY SHARE;
  SELECT * INTO r FROM listing_reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF r.subject_id <> me THEN outcome := 'not_the_subject'; RETURN; END IF;
  IF r.reply IS NOT NULL THEN outcome := 'already_replied'; RETURN; END IF;
  UPDATE listing_reviews SET reply = v_text, replied_at = now() WHERE id = p_review RETURNING replied_at INTO replied;
  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;
  -- 0450: the tap opens the chat the deal rated is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(r.subject_id, r.rater_id, 'listing', r.listing_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          left(v_name, 40) || ': ' || CASE WHEN length(v_text) > 60 THEN left(v_text, 60) || '...' ELSE v_text END,
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'replied';
END $$;
REVOKE ALL ON FUNCTION listing_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_reply(uuid, text) TO mokawlon_app;

-- advert_chats_sync: 0447's statement; a close and a reopen open the chat they changed
CREATE OR REPLACE FUNCTION advert_chats_sync(p_kind text, p_advert uuid, p_tell boolean DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; owner_ uuid; owner_left boolean; since_now uuid; marked integer;
BEGIN
  IF p_kind IS NULL OR p_advert IS NULL OR p_kind NOT IN ('property', 'listing', 'request') THEN RETURN 0; END IF;
  SELECT * INTO c FROM advert_closure(p_kind, p_advert);
  owner_ := CASE p_kind
              WHEN 'property' THEN (SELECT p.owner_id FROM properties p WHERE p.id = p_advert)
              WHEN 'listing'  THEN (SELECT l.owner_id FROM listings l WHERE l.id = p_advert)
              WHEN 'request'  THEN (SELECT q.customer_id FROM requests q WHERE q.id = p_advert)
            END;
  -- The leaver rule (0442): read here, at COMMIT, after account_delete has marked the account.
  owner_left := EXISTS (SELECT 1 FROM accounts o WHERE o.id = owner_ AND o.deleted_at IS NOT NULL);
  -- The smallest id a notice written in this transaction can carry (uuidv7: its first 48 bits are the millisecond it was made, at or
  -- after now()), so "already told in this transaction" reads that person's newest notices through notifications_inbox, not all.
  since_now := (lpad(to_hex(floor(extract(epoch FROM now()) * 1000)::bigint), 12, '0') || repeat('0', 20))::uuid;
  WITH want AS (
    SELECT v.id, v.closed_as AS was,
           CASE WHEN NOT c.closed THEN NULL
                WHEN v.party_low = c.agreed_low AND v.party_high = c.agreed_high THEN 'agreed'
                ELSE 'readOnly' END AS now_as
      FROM conversations v
     WHERE v.advert_kind = p_kind AND v.advert_id = p_advert
  ), changed AS (
    UPDATE conversations x
       SET closed_as = w.now_as,
           closed_at = CASE WHEN w.now_as IS NULL THEN NULL ELSE coalesce(x.closed_at, c.since, now()) END
      FROM want w
     WHERE x.id = w.id AND x.closed_as IS DISTINCT FROM w.now_as
    RETURNING x.id, x.party_low, x.party_high, x.project_summary, w.now_as
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT t.who, 'system'::notification_type,
           CASE WHEN t.now_as IS NULL
                THEN CASE WHEN p_kind = 'request' THEN 'أُعيد فتح المشروع' ELSE 'أُعيد فتح الإعلان' END
                ELSE CASE WHEN p_kind = 'request' THEN 'تم إغلاق المشروع' ELSE 'تم إغلاق الإعلان' END END,
           CASE WHEN p_kind = 'request' THEN 'المشروع' ELSE 'الإعلان' END
             || CASE WHEN t.label = '' THEN '' ELSE ' «' || t.label || '»' END
             || CASE WHEN t.now_as IS NULL THEN ' الذي تواصلت بشأنه متاح من جديد، ويمكنك متابعة المحادثة.'
                     ELSE ' الذي تواصلت بشأنه لم يعد متاحًا، وأُغلقت المحادثة بشأنه.' END,
           -- 0450: the chat it changed, closed or open again (until 0450 the chats page, on «مغلقة» for a close).
           'chat'::notification_target, t.id,
           true
      FROM (SELECT CASE WHEN ch.party_low = owner_ THEN ch.party_high WHEN ch.party_high = owner_ THEN ch.party_low END AS who,
                   ch.id, ch.party_low, ch.party_high, ch.now_as,
                   coalesce(left(app_trim(regexp_replace(ch.project_summary, '[[:space:]]+', ' ', 'g')), 40), '') AS label
              FROM changed ch
             -- Into 'agreed': the pair's own agreement told them.
             WHERE ch.now_as IS DISTINCT FROM 'agreed') t
      JOIN accounts a ON a.id = t.who AND a.deleted_at IS NULL
     -- NULL (the default) tells; only the backfill's false does not.
     WHERE p_tell IS NOT FALSE
       AND NOT app_is_etl()
       AND NOT owner_left
       AND t.who IS DISTINCT FROM app_account_id()
       AND NOT EXISTS (SELECT 1 FROM blocks k
                        WHERE (k.blocker_id = t.party_low AND k.blocked_id = t.party_high)
                           OR (k.blocker_id = t.party_high AND k.blocked_id = t.party_low))
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = t.who AND n.id >= since_now AND n.created_at = now())
    RETURNING 1
  )
  SELECT count(*)::int INTO marked FROM changed;
  RETURN marked;
END $$;
REVOKE ALL ON FUNCTION advert_chats_sync(text, uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The three comments that named the old target: that clause, and nothing else
-- ---------------------------------------------------------------------------------------------------------------------------------
COMMENT ON FUNCTION trg_properties_void_deals() IS
  'S-A (0396): an ad that left the live set voids its open proposal in the same transaction. Fired by properties_void_deals. 0434: the person named is told, one system notice by the system that opens the deal''s chat (0450; myChats when the pair has none); not a deleted account, not the caller, not in ETL mode.';
COMMENT ON FUNCTION trg_listings_void_deals() IS
  'S-G1 (0413): a listing that left the live set voids its open proposal in the same transaction. Fired by listings_void_deals. 0434: the person named is told, one system notice by the system that opens the deal''s chat (0450; myChats when the pair has none); not a deleted account, not the caller, not in ETL mode.';
COMMENT ON FUNCTION advert_chats_sync(text, uuid, boolean) IS
  '0447: marks every chat about one advert from advert_closure (agreed, readOnly, or open again) and tells the party who is not the owner, by the system: «تم إغلاق …» and «أُعيد فتح …», each opening the chat it changed (0450). Not the actor, the owner, the pair into agreed, a deleted account, the ETL, a blocked pair, anyone already told in this transaction, nor anyone once the owner has left; nobody at all when p_tell is false (NULL, the default, tells). Never raises. Returns how many chats it marked. Called at COMMIT by the *_chats_follow triggers, and by 0447''s backfill with p_tell false.';
