-- Up Migration
-- منصة مقاولون — 0561 (goods B10, the rent half, RT1): a deal knows whether it was a sale or a rental, and a rental's notices say «استئجار».
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- A good on rent is agreed in the chat as a sale is (0413, 0555): the owner's «تم الاتفاق», the renter's «نعم». Every notice of it
-- said the SALE's verb: «هل أخذت هذه السلعة؟», «تأكيد أخذ سلعتك», «كيف كان التعامل مع البائع؟» to a person who rented an
-- excavator for a week. The goods plan's words (§4.3): a rental's deal verb is «استئجار السلعة», its publisher «المؤجّر». And D3
-- (owner, 25 Nov 2026): a rented good is closed until its owner puts it back on offer, «متاح للتأجير مرة أخرى», then rented
-- and rated again; the owner was never told where that door is.
--
-- No deal row knew its mode: a deal names its listing, and a rented listing is off the live set its renter reads. So:
--
-- ## What changes
--
--   1. listing_deals.offer_group: the good's mode when the deal was written, copied as listing_title and unit_key are (0413,
--      0556), so a later edit of the good cannot change what an old deal says. A BEFORE INSERT trigger writes it from the listing,
--      always (a caller's value is overwritten): every path agrees, and no door has to pass it. Existing deals take their
--      listing's mode now. No index: no query filters on it. The app reads it through the table's SELECT grant (0413); it has
--      no write grant on the table.
--   2-6. The words, for a RENTAL only; a sale's notices are unchanged, byte for byte. Each body is the live one with one CASE:
--        listing_deal_propose   «هل استأجرت هذه السلعة؟» «… وأنك استأجرت السلعة. …»
--        listing_deal_answer    «تأكيد استئجار سلعتك» «… ويمكنه الآن تقييمك. وحين تعود إليك السلعة اختر «متاح للتأجير مرة أخرى» في
--                               «عروضي».»; «لم يتم تأكيد استئجار السلعة» «رفض الطرف الآخر تأكيد استئجار «X». …»
--        listing_deal_withdraw  «لم يعد مطلوبًا منك تأكيد استئجار «X».»
--        trg_listings_void_deals «لم يعد مطلوبًا منك تأكيد استئجار «X»، لأن الإعلان لم يعد معروضًا.»
--        rating_reminders_sweep «… كيف كان التعامل مع المؤجّر؟ …» (the good branch's role says 'renter'; nothing else reads it)
--      Each reads the DEAL's offer_group (the propose door reads the listing it locks, which the trigger copies in the same moment).
--      A rental is taken whole (listing_takes_in_part, 0556), so the part-take sentences are a sale's only and stay.
--      A replaced function is restated with its live grants.
--
-- Left as they are: the block's notice (trg_blocks_tell, 0528) and the leaving account's (account_delete, 0539) still say «تأكيد
-- أخذ «X»» of a rental: two rare cancellation notices inside other lanes' large shared functions (goods OPEN E17).
--
-- Read cost: one primary-key probe of listings per deal written (deals are a few a day per seller). The notices read nothing new.

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 1. A deal knows its mode
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listing_deals ADD COLUMN offer_group text;

-- Existing deals: their listing's mode now. listing_deals_move fires on UPDATE OF state only: this wakes nothing.
UPDATE listing_deals d SET offer_group = l.offer_group FROM listings l WHERE l.id = d.listing_id;

ALTER TABLE listing_deals ALTER COLUMN offer_group SET NOT NULL;
ALTER TABLE listing_deals ADD CONSTRAINT listing_deals_offer_group_check CHECK (offer_group IN ('sale', 'rent', 'wanted'));
COMMENT ON COLUMN listing_deals.offer_group IS
  '0561 (goods B10, rent half): the good''s mode when this deal was written (listings.offer_group), copied by trg_listing_deals_mode as listing_title is, so a later edit of the good cannot change what the deal says: a rental''s deal and notices say «استئجار», a sale''s «أخذ».';

CREATE FUNCTION trg_listing_deals_mode()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Always the listing's, whatever the caller wrote: one source for every path. The foreign key guarantees the row.
  NEW.offer_group := (SELECT l.offer_group FROM listings l WHERE l.id = NEW.listing_id);
  RETURN NEW;
END $function$;
COMMENT ON FUNCTION trg_listing_deals_mode() IS
  '0561 (goods B10, rent half): a new deal copies its good''s mode (listings.offer_group) into listing_deals.offer_group, overwriting any value the INSERT named.';
REVOKE ALL ON FUNCTION trg_listing_deals_mode() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER listing_deals_mode BEFORE INSERT ON listing_deals FOR EACH ROW EXECUTE FUNCTION trg_listing_deals_mode();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 2. The proposal (live 0556)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listing_deal_propose(p_listing uuid, p_thread uuid, p_quantity numeric DEFAULT NULL, OUT outcome text, OUT deal_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); l listings%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid; v_notice uuid;
  -- 0556 (goods PT1c-b): whether the good is taken in parts, what is free of it, what this proposal takes and in which unit.
  v_part boolean; v_free numeric; v_q numeric; v_unit_key text; v_unit_raw text; v_decimals smallint;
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
  -- 0556: a good taken whole keeps one open proposal per GOOD and takes no amount but its own stated quantity; one taken in
  -- parts keeps one per BUYER, and asks only for what is free. Every refusal here comes before the meters, so none spends one.
  v_part := listing_takes_in_part(l.offer_group, l.quantity, l.unit_key, l.unit_raw);
  IF NOT v_part THEN
    IF p_quantity IS NOT NULL AND p_quantity IS DISTINCT FROM l.quantity THEN outcome := 'whole_only'; RETURN; END IF;
    IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.state = 'proposed') THEN
      outcome := 'already_proposed'; RETURN;
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.taker_id = taker AND d.state = 'proposed') THEN
      outcome := 'already_proposed'; RETURN;
    END IF;
    v_free := listing_free(p_listing);
    IF p_quantity IS NULL THEN
      -- An app before goods PT2 sends no amount: a whole take, as before, and only while nothing of the good is asked already.
      IF v_free < l.quantity THEN outcome := 'already_proposed'; RETURN; END IF;
    ELSE
      -- A counted unit (decimals 0) takes no fraction, except exactly what is free: a good written as «2.5 كيس» before the
      -- units counted can still be taken whole.
      SELECT u.decimals INTO v_decimals FROM listing_units u WHERE u.key = l.unit_key;
      IF p_quantity <= 0 OR p_quantity <> round(p_quantity, 3)
         OR (v_decimals = 0 AND p_quantity <> trunc(p_quantity) AND p_quantity <> v_free) THEN
        outcome := 'bad_quantity'; RETURN;
      END IF;
      IF p_quantity > v_free THEN outcome := 'stock_short'; RETURN; END IF;
      -- The amount and the good's unit, copied as the title is: a later edit of the good cannot change what this deal quotes.
      v_q := p_quantity; v_unit_key := l.unit_key; v_unit_raw := nullif(l.unit_raw, '');
    END IF;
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
  -- 0520: the proposal's own notice is NAMED before either row is written, and the deal holds it: when the deal stops being
  -- proposed, however it stops, the trigger on the deal reads that one notice (and no other) as read.
  v_notice := uuidv7();
  INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, proposal_notice_id, quantity, unit_key, unit_raw)
  VALUES (p_listing, me, taker, v_title, v_notice, v_q, v_unit_key, v_unit_raw) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'listing', p_listing);
  INSERT INTO notifications (id, account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (v_notice, taker, 'dealProposed',
          -- 0561: a rental's words (goods B10, D3); a sale's unchanged, byte for byte.
          CASE WHEN l.offer_group = 'rent' THEN 'هل استأجرت هذه السلعة؟' ELSE 'هل أخذت هذه السلعة؟' END,
          CASE WHEN v_q IS NULL
               THEN 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك '
                    || CASE WHEN l.offer_group = 'rent' THEN 'استأجرت' ELSE 'أخذت' END
                    || ' السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.'
               ELSE 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت منه ' || listing_count_words(v_q, v_unit_key, v_unit_raw, 'acc')
                    || '. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك ' || CASE WHEN v_q = l.quantity THEN 'يُغلق الإعلان و' ELSE '' END
                    || 'يتيح لك تقييم صاحبه.' END,
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid, numeric) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 3. The answer (live 0555)
-- ---------------------------------------------------------------------------------------------------------------------------------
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
      VALUES (d.owner_id, 'dealConfirmed',
              -- 0561: a rental's words, and the way back (D3: it is rented again once its owner puts it back on offer).
              CASE WHEN d.offer_group = 'rent' THEN 'تأكيد استئجار سلعتك' ELSE 'تأكيد أخذ سلعتك' END,
              CASE WHEN d.quantity IS NULL
                   THEN 'أُغلق إعلان «' || notice_cut(d.listing_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.'
                        || CASE WHEN d.offer_group = 'rent'
                                THEN ' وحين تعود إليك السلعة اختر «متاح للتأجير مرة أخرى» في «عروضي».' ELSE '' END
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
    VALUES (d.owner_id, 'dealDeclined',
            -- 0561: a rental's words.
            CASE WHEN d.offer_group = 'rent' THEN 'لم يتم تأكيد استئجار السلعة' ELSE 'لم يتم تأكيد أخذ السلعة' END,
            CASE WHEN d.quantity IS NULL
                 THEN 'رفض الطرف الآخر تأكيد ' || CASE WHEN d.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(d.listing_title, 40) || '». لم يُغلق الإعلان.'
                 ELSE 'رفض الطرف الآخر تأكيد أخذ ' || v_q || ' من «' || notice_cut(d.listing_title, 40) || '». لم يتغير إعلانك.' END,
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 4. The withdrawal (live 0454)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listing_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
          -- 0561: a rental's words.
          'لم يعد مطلوبًا منك تأكيد ' || CASE WHEN d.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(d.listing_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_withdraw(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 5. The void when the good leaves the live set (live 0454)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_listings_void_deals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- 0450: the tap opens the chat each deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  WITH voided AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE listing_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, listing_title, offer_group, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat
  )
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         -- 0561: a rental's words.
         'لم يعد مطلوبًا منك تأكيد ' || CASE WHEN v.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END
         || ' «' || notice_cut(v.listing_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,
         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_listings_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 6. The rating reminder, the good branch (live 0558)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rating_reminders_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE told_ int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  WITH due AS (
    (SELECT 'hire'::text AS kind, e.id AS thing_id, p.account_id, p.role::text AS role,
            'request'::notification_target AS target_type, e.request_id AS target_id,
            nullif(app_trim(pt.label), '') AS title
       FROM engagements e
       JOIN engagement_parties p ON p.engagement_id = e.id
       JOIN accounts me ON me.id = p.account_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = p.counterparty_id AND them.deleted_at IS NULL
       JOIN requests q ON q.id = e.request_id AND q.deleted_at IS NULL
       LEFT JOIN project_types pt ON pt.key = q.project_type_key
      WHERE (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL)
        AND coalesce(e.completed_at, e.cancelled_at) <= now() - interval '3 days'
        AND coalesce(e.completed_at, e.cancelled_at) > now() - interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.engagement_id = e.id AND r.rater_id = p.account_id AND NOT r.legacy)
        AND NOT EXISTS (SELECT 1 FROM engagements e2 JOIN engagement_parties p2 ON p2.engagement_id = e2.id
                         WHERE p2.account_id = p.account_id AND e2.request_id = e.request_id
                           AND (e2.hired_at, e2.id) > (e.hired_at, e.id))
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'hire' AND m.thing_id = e.id AND m.account_id = p.account_id)
      ORDER BY coalesce(e.completed_at, e.cancelled_at), e.id, p.account_id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'property', d.id, d.taker_id, 'taker',
            CASE WHEN c.chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(c.chat, d.property_id),
            notice_cut(coalesce(nullif(app_trim(d.property_title), ''), 'العقار'), 40)
       FROM property_deals d
       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM property_reviews r WHERE r.property_id = d.property_id)
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'property' AND m.thing_id = d.id AND m.account_id = d.taker_id)
      ORDER BY d.answered_at, d.id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'good', d.id, d.taker_id, CASE WHEN d.offer_group = 'rent' THEN 'renter' ELSE 'taker' END, -- 0561
            CASE WHEN c.chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(c.chat, d.listing_id),
            notice_cut(coalesce(nullif(app_trim(d.listing_title), ''), 'السلعة'), 40)
       FROM listing_deals d
       JOIN listings l ON l.id = d.listing_id
       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        -- 0558: the deal may still be rated by its taker (listing_review_open), and for a good rated once by each buyer only
        -- their FIRST open deal on it is reminded, in this sweep's own order (answered_at, id): two takes remind once.
        AND listing_review_open(d.id)
        AND (listing_rated_per_deal(l.offer_group)
             OR NOT EXISTS (SELECT 1 FROM listing_deals e
                             WHERE e.listing_id = d.listing_id AND e.taker_id = d.taker_id
                               AND (e.answered_at, e.id) < (d.answered_at, d.id)
                               AND listing_review_open(e.id)))
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'good' AND m.thing_id = d.id AND m.account_id = d.taker_id)
      ORDER BY d.answered_at, d.id LIMIT app_batch(p_limit, 200))
  ), marked AS (
    INSERT INTO rating_reminders (kind, thing_id, account_id)
    SELECT d.kind, d.thing_id, d.account_id FROM due d
    ON CONFLICT DO NOTHING
    RETURNING kind, thing_id, account_id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT d.account_id, 'system', 'لم تقيّم بعد',
           CASE
             WHEN d.kind = 'hire'
               THEN CASE WHEN d.title IS NULL THEN 'انتهى المشروع. ' ELSE 'انتهى مشروع «' || d.title || '». ' END
                 || CASE WHEN d.role = 'customer' THEN 'كيف كان أداء المقاول؟ تقييمك يساعد غيرك على الاختيار.'
                         ELSE 'كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.' END
             WHEN d.kind = 'property'
               THEN 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع المعلن؟ تقييمك يظهر للجميع ويساعدهم.'
             ELSE 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع '
                  || CASE WHEN d.role = 'renter' THEN 'المؤجّر' ELSE 'البائع' END || '؟ تقييمك يظهر للجميع ويساعدهم.'
           END,
           d.target_type, d.target_id, true
      FROM due d JOIN marked m ON m.kind = d.kind AND m.thing_id = d.thing_id AND m.account_id = d.account_id
    RETURNING 1
  )
  SELECT count(*) INTO told_ FROM told;
  RETURN told_;
END $function$;
REVOKE ALL ON FUNCTION rating_reminders_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION rating_reminders_sweep(integer) TO mokawlon_worker;

