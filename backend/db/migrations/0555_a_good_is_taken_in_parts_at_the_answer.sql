-- Up Migration
-- منصة مقاولون — 0555 (goods PT1c-a): the answer door understands an amount: a yes to part of a good's stock keeps the rest on sale, a yes to the rest closes it, and a yes to more than is left is refused (goods partial plan §2.2).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner's 25 Nov answer (option b): a buyer may take part of a good's stock and the good stays on sale with the rest. The
-- proposal says how much (listing_deals.quantity, 0553); the answer door is where the stock moves. It must understand an amount
-- before any door can write one (goods PT1c-b's propose door is the first), so it lands first. Every deal written so far has
-- quantity NULL, and the door closes such a deal exactly as before, with the same words: nothing anybody can do today changes.
--
-- ## What changes (listing_deal_answer, 0454's statement with counted changes; its test holds them)
--
--   * The good's row is read under the lock the door already takes (`SELECT … INTO l … FOR UPDATE` for `PERFORM … FOR UPDATE`).
--   * YES, after the checks of today (settled, blocked, not live), in this order:
--       1. the belt: the deal asks for more than the good has left (`d.quantity > l.quantity`). The propose door counts a
--          proposal of a blocked or suspended buyer as 0 against the stock, so after an unblock or an unsuspension its «نعم»
--          can ask for stock another buyer took. The deal is voided, the answer is the new outcome `stock_gone` (409 on the
--          route), and the seller is told: a system notice, «أُلغي طلب التأكيد».
--       2. the deal is confirmed with `left_after`, what the good has after it: 0 when it takes the rest.
--       3. it CLOSES (no amount, or exactly what is left): the good is sold as before, and `sold_quantity` grows by the amount
--          (a deal with no amount: by the whole stock). A deal with no amount keeps today's words; one with an amount says it.
--          Each EARLIER buyer of this round (a confirmed deal, not reopened, that left stock, not this buyer, live, not blocked
--          with the seller) is told «بيعت بقية «…»»: their chat stays open (0552), so no other notice reaches them.
--       4. a PART: the good keeps its status, `deal_status` («محجوز» stays «محجوز») and approval (0554's proof): quantity
--          goes down by the amount, min_order to least(min_order, what is left), sold_quantity up, and a price that no longer
--          means anything for what is left is cleared to «السعر عند الطلب» (a total, an unstated or a unit-less price, or one
--          written in words; a price per unit stays). The seller is told what is left (and that the price was cleared), and
--          each person who saved the good or contacted the seller about it, one notice each, «تغيّرت كمية «…»»: never the
--          seller, never this buyer (who acted), never a pair blocked with the seller, never twice within a quarter hour for
--          the same good (0471's rate).
--   * NO: a deal with an amount says it, «… لم يتغير إعلانك»; one with none keeps today's words.
--
-- A part take wakes no other notice: the good stays live, so the void (0434), the savers' (0471), the chats' (0447) and the
-- reservation's (0468) triggers do not fire, and 0554 keeps it out of review, so the moderators hear nothing.
--
-- The words are the goods partial plan's §3.3, with the amounts in listing_count_words (0553), which follows the app's count
-- words: the deal's own unit (copied onto it at propose), the case each sentence needs.
--
-- Lock order unchanged: accounts KEY SHARE → listings FOR UPDATE → the deal FOR UPDATE. Two answers on one good serialise on the
-- good's row, and the second reads the stock the first left.
--
-- Reads: saved_listings by listing_id (saved_listings_target), advert_contacts by (kind, advert_id) (its primary key), the
-- round's deals by listing_id (listing_deals_listing_taker). No new index.

-- listing_deal_answer: 0454's statement with the counted changes above
CREATE OR REPLACE FUNCTION public.listing_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_chat uuid;
  -- 0555 (goods PT1c-a): the good, read under its lock; what the deal leaves; whether the price clears; the amounts in words.
  l listings%ROWTYPE; v_left numeric; v_clears boolean; v_q text; v_left_words text; v_title text;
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
  SELECT * INTO l FROM listings WHERE id = v_listing FOR UPDATE;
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
  -- 0555: a deal with an amount says it, in the deal's own unit (copied onto it at propose), after a preposition (genitive).
  IF d.quantity IS NOT NULL THEN
    v_q := listing_count_words(d.quantity, d.unit_key, d.unit_raw, 'gen');
  END IF;
  IF p_accept THEN
    -- 0555: the belt. The propose door counts a proposal of a blocked or suspended buyer as 0 against the stock, so after an
    -- unblock or an unsuspension its «نعم» can ask for more than another buyer left. Refused, the proposal voided, the seller told.
    IF d.quantity > l.quantity THEN
      UPDATE listing_deals SET state = 'voided', answered_at = now() WHERE id = d.id;
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
      VALUES (d.owner_id, 'system', 'أُلغي طلب التأكيد',
              'لم تعد الكمية التي طلبت من الطرف الآخر تأكيدها متوفرة في «' || notice_cut(d.listing_title, 40) || '»، فأُلغي الطلب.',
              CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), true);
      deal_state := 'voided'; outcome := 'stock_gone'; RETURN;
    END IF;
    -- 0555: what the good has after this deal: 0 when it takes the rest (no amount is a whole take; the belt above keeps it >= 0).
    v_left := CASE WHEN d.quantity IS NULL THEN 0 ELSE l.quantity - d.quantity END;
    -- The deal first: once it is 'confirmed' the void trigger, woken by the sale below, finds nothing open to void.
    UPDATE listing_deals SET state = 'confirmed', answered_at = now(), left_after = v_left WHERE id = d.id;
    IF v_left = 0 THEN
      -- 0555: it CLOSES, as before; sold_quantity (0553) grows by the amount, by the whole stock for a deal with none.
      UPDATE listings SET deal_status = 'sold', sold_quantity = sold_quantity + coalesce(d.quantity, quantity) WHERE id = d.listing_id;
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
      VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',
              CASE WHEN d.quantity IS NULL
                   THEN 'أُغلق إعلان «' || notice_cut(d.listing_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.'
                   ELSE 'أكد الطرف الآخر أخذ ' || v_q || ' من «' || notice_cut(d.listing_title, 40)
                        || '»، وبيعت الكمية كلها فأُغلق الإعلان. ويمكنه الآن تقييمك.' END,
              CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
      -- 0555: each EARLIER buyer of this round. Their chat stays open (0552), so nothing else tells them the rest is gone. A
      -- round ends when the good leaves 'sold' (0447 stamps reopened_at); a deal that left stock is a part; never this buyer.
      -- A block is read from blocks itself: blocked_between answers false for a pair its caller is not in (as advert_chats_sync).
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
      SELECT t.taker_id, 'listingUpdate', 'بيعت بقية «' || notice_cut(d.listing_title, 40) || '»',
             'بيعت بقية «' || notice_cut(d.listing_title, 40) || '» وأُغلق الإعلان، ويمكنكما متابعة المحادثة.',
             CASE WHEN t.chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(t.chat, d.listing_id), true
        FROM (SELECT e.taker_id, deal_conversation(d.owner_id, e.taker_id, 'listing', d.listing_id) AS chat
                FROM (SELECT DISTINCT x.taker_id FROM listing_deals x
                       WHERE x.listing_id = d.listing_id AND x.state = 'confirmed' AND x.reopened_at IS NULL
                         AND x.left_after > 0 AND x.taker_id <> me) e
               WHERE account_is_live(e.taker_id)
                 AND NOT EXISTS (SELECT 1 FROM blocks k
                                  WHERE (k.blocker_id = e.taker_id AND k.blocked_id = d.owner_id)
                                     OR (k.blocker_id = d.owner_id AND k.blocked_id = e.taker_id))) t;
    ELSE
      -- 0555: a PART. The good stays on sale with the rest: its status, deal_status and approval stay (0554 reads this write as
      -- the system's). A price that no longer means anything for what is left is cleared to «السعر عند الطلب»: a total, an
      -- unstated or a unit-less price, or one written in words. A price per unit stays.
      v_clears := coalesce(l.price > 0 AND (l.price_unit IS NULL OR l.price_unit IN ('total', 'unstated')), false)
                  OR l.price_text <> '';
      UPDATE listings SET quantity = v_left, min_order = least(min_order, v_left), sold_quantity = sold_quantity + d.quantity,
                          price = CASE WHEN v_clears THEN NULL ELSE price END,
                          price_unit = CASE WHEN v_clears THEN 'unstated' ELSE price_unit END,
                          price_text = CASE WHEN v_clears THEN '' ELSE price_text END
       WHERE id = d.listing_id;
      v_left_words := listing_count_words(v_left, d.unit_key, d.unit_raw, 'nom');
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
      VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',
              'أكد الطرف الآخر أخذ ' || v_q || ' من «' || notice_cut(d.listing_title, 40) || '»، وبقي في إعلانك ' || v_left_words
              || CASE WHEN v_clears THEN '، ويظهر سعره «عند الطلب» حتى تعدّله' ELSE '' END || '. ويمكنه الآن تقييمك.',
              CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
      -- 0555: each person who saved the good or contacted the seller about it, once (a person who did both: once). Never the
      -- seller, never this buyer, never a pair blocked with the seller; one per person per good per quarter hour (0471's rate).
      v_title := 'تغيّرت كمية «' || notice_cut(d.listing_title, 40) || '»';
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
      SELECT s.who, 'listingUpdate', v_title,
             'بيع جزء من «' || notice_cut(d.listing_title, 40) || '»، والمتوفر الآن ' || v_left_words
             || CASE WHEN v_clears THEN '، ويظهر سعره «عند الطلب».' ELSE '.' END,
             'listing', d.listing_id, true
        FROM (SELECT x.account_id AS who FROM saved_listings x WHERE x.listing_id = d.listing_id
              UNION
              SELECT c.other_id FROM advert_contacts c WHERE c.kind = 'listing' AND c.advert_id = d.listing_id) s
       WHERE s.who <> d.owner_id AND s.who <> me
         AND NOT EXISTS (SELECT 1 FROM blocks k
                          WHERE (k.blocker_id = s.who AND k.blocked_id = d.owner_id)
                             OR (k.blocker_id = d.owner_id AND k.blocked_id = s.who))
         AND NOT EXISTS (SELECT 1 FROM notifications n
                          WHERE n.account_id = s.who AND n.target_id = d.listing_id AND n.title = v_title
                            AND n.created_at > now() - interval '15 minutes');
    END IF;
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE listing_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ السلعة',
            CASE WHEN d.quantity IS NULL
                 THEN 'رفض الطرف الآخر تأكيد أخذ «' || notice_cut(d.listing_title, 40) || '». لم يُغلق الإعلان.'
                 ELSE 'رفض الطرف الآخر تأكيد أخذ ' || v_q || ' من «' || notice_cut(d.listing_title, 40) || '». لم يتغير إعلانك.' END,
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;
