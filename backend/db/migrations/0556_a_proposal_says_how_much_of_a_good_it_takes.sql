-- Up Migration
-- منصة مقاولون — 0556 (goods PT1c-b): a proposal says how much of a good it takes: the propose door takes an amount, refuses one that is not free, and a good taken whole stays as it was (goods partial plan §2.1).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner's 25 Nov answer (option b): a buyer may take part of a good's stock and the good stays on sale with the rest. The
-- answer door understands an amount since 0555; this is the door that writes one. An app before goods PT2 sends no amount, and
-- such a proposal is a whole take, as before, with the same words.
--
-- ## What changes
--
--   * listing_takes_in_part(offer_group, quantity, unit_key, unit_raw): whether a good is taken in parts. A sale (the group
--     holds the old clearance and exchange too) with a stated quantity and a unit (a key, or the seller's own words). Every
--     other good (a rent, a wanted post, no quantity, no unit) is taken whole. Plain arguments, so a reader of listings_live
--     can ask it too (goods PT1c-c's candidates).
--   * listing_free(listing): how much of the CALLER'S OWN good is free, in the good's unit: its quantity less what its open
--     proposals ask for. An open proposal with no amount asks for the whole stock; one whose buyer has left or is suspended,
--     or is blocked with the seller (either way round), asks for nothing, and the answer door's belt (0555) refuses its «نعم»
--     if that stock went meanwhile. It reads `blocks` itself: blocked_between answers false to anyone outside the pair
--     (docs/LESSONS.md, 8 Dec). NULL for a good that is not the caller's. Only the doors call it for now (no app grant).
--   * listing_deal_propose gains a third argument, p_quantity (DEFAULT NULL, so a two-argument call is this one): the
--     two-argument function is dropped and the three-argument one created, as 0487 did. Its body is 0520's with counted
--     changes (its test holds them). The check of «any open proposal on the good» becomes, in this order:
--       - a good taken whole: an amount other than its own stated quantity is refused (`whole_only`); then any open proposal
--         on the good is `already_proposed`, as before. Its deal stores no amount, even when its own quantity was sent.
--       - a good taken in parts:
--           1. an open proposal to the same buyer is `already_proposed`;
--           2. no amount (an app before PT2): `already_proposed` when anything of the good is asked already; else a whole
--              take, stored with no amount, as before;
--           3. an amount of zero or less, with more than three decimals, or with a fraction on a counted unit (decimals 0)
--              unless it is exactly what is free (a good written as «2.5 كيس» before the units counted) is `bad_quantity`;
--           4. more than is free is `stock_short`;
--           5. else the deal stores the amount and the good's unit (its key, or its own words), as listing_title is copied.
--     Every refusal comes before the meters, as before, so none spends one.
--     The DROP takes the door's comment with it, so the comment is restated word for word as 0440 left it (0440's, 0445's and
--     0450's tests hold it as installed).
--   * The proposal's notice says the amount: «يفيد صاحب «…» بأنكما اتفقتما وأنك أخذت منه 120 كيسًا. أكّد ذلك أو ارفضه من
--     المحادثة؛ تأكيدك يتيح لك تقييم صاحبه.», and «تأكيدك يُغلق الإعلان ويتيح …» when the amount is the whole stock. A
--     proposal with no amount keeps today's words.
--
-- No backfill: a proposal already open has no amount, which listing_free counts as the whole stock and the answer door closes
-- as a whole take (goods pt1c PLAN, «decided by the lead»; 0553's header expected one here).
--
-- Lock order unchanged: accounts FOR SHARE (the buyer) → the good FOR UPDATE. Two proposals on one good serialise on the good's
-- row, so the second reads the stock the first asked for.
--
-- Reads: listing_deals by listing_id (listing_deals_listing_taker), blocks by its primary key, listing_units by its key. No new
-- index.

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Whether a good is taken in parts
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION listing_takes_in_part(p_offer_group text, p_quantity numeric, p_unit_key text, p_unit_raw text)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO 'public'
AS $function$
  -- app_trim: what Dart's trim() strips (0339), as listing_count_words reads the seller's own unit words.
  SELECT coalesce(p_offer_group = 'sale' AND p_quantity > 0
                  AND (p_unit_key IS NOT NULL OR app_trim(coalesce(p_unit_raw, '')) <> ''), false)
$function$;
COMMENT ON FUNCTION listing_takes_in_part(text, numeric, text, text) IS
  '0556 (goods PT1c-b): whether a good is taken in parts: a sale with a stated quantity and a unit (a key or its own words). Every other good is taken whole. Plain arguments, so a reader of listings_live can ask it.';
REVOKE ALL ON FUNCTION listing_takes_in_part(text, numeric, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_takes_in_part(text, numeric, text, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- How much of the caller's own good is free
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION listing_free(p_listing uuid)
  RETURNS numeric
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
  -- The caller's own good only: what is asked of a good tells who is buying it.
  SELECT greatest(0, l.quantity - coalesce((
           SELECT sum(CASE
                        -- 1. a buyer who left, is suspended, or is blocked with the seller (either way round) asks for nothing;
                        --    `blocks` read here, as blocked_between answers false to anyone outside the pair.
                        WHEN NOT account_is_live(d.taker_id)
                          OR EXISTS (SELECT 1 FROM blocks k
                                      WHERE (k.blocker_id = d.taker_id AND k.blocked_id = l.owner_id)
                                         OR (k.blocker_id = l.owner_id AND k.blocked_id = d.taker_id)) THEN 0
                        -- 2. a proposal with no amount asks for the whole stock.
                        ELSE coalesce(d.quantity, l.quantity) END)
             FROM listing_deals d
            WHERE d.listing_id = l.id AND d.state = 'proposed'), 0))
    FROM listings l
   WHERE l.id = p_listing AND l.owner_id = app_account_id()
$function$;
COMMENT ON FUNCTION listing_free(uuid) IS
  '0556 (goods PT1c-b): how much of the caller''s own good is free: its quantity less what its open proposals ask (no amount = the whole stock; a buyer who left, is suspended or is blocked with the seller = nothing), never below 0. NULL for a good that is not the caller''s.';
REVOKE ALL ON FUNCTION listing_free(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The propose door takes an amount (0487's way: the old signature dropped, the new one created with the argument DEFAULT NULL)
-- ---------------------------------------------------------------------------------------------------------------------------------
DROP FUNCTION listing_deal_propose(uuid, uuid);

-- listing_deal_propose: 0520's statement with the counted changes above
CREATE FUNCTION public.listing_deal_propose(p_listing uuid, p_thread uuid, p_quantity numeric DEFAULT NULL, OUT outcome text, OUT deal_id uuid)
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
  VALUES (v_notice, taker, 'dealProposed', 'هل أخذت هذه السلعة؟',
          CASE WHEN v_q IS NULL
               THEN 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.'
               ELSE 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت منه ' || listing_count_words(v_q, v_unit_key, v_unit_raw, 'acc')
                    || '. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك ' || CASE WHEN v_q = l.quantity THEN 'يُغلق الإعلان و' ELSE '' END
                    || 'يتيح لك تقييم صاحبه.' END,
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid, numeric) TO mokawlon_app;
COMMENT ON FUNCTION listing_deal_propose(uuid, uuid, numeric) IS
  'S-G1 (0413): the publisher of a live, non-wanted listing proposes a deal to the other party of their thread, who must have contacted THIS listing. Refusals are outcomes and write nothing. 0440: the person named''s account row is taken FOR SHARE before they are read as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.';
