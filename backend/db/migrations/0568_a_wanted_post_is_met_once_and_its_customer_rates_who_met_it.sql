-- Up Migration
-- منصة مقاولون — 0568 (goods B10, the wanted half, WT1): a wanted post is met once, through the chat, and its customer rates the supplier who met it.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 9 Dec 2026, first-hand to goods: «wanted came from the cutomer side … there should be only one rating that the user will
-- give the supplier then the ad should be closed whatever happens for this», then, on the plan (goods/wanted PLAN v3): «go on strat».
-- A wanted post («مطلوب للشراء» / «مطلوب للإيجار») is the CUSTOMER's. Suppliers answer it in the chat. The customer asks ONE supplier
-- «تم الاتفاق؟»; the supplier confirms («نعم، لبّيت الطلب») or refuses. The yes closes the post FOR GOOD («تمت تلبية الطلب»), and the
-- customer rates that supplier once. The supplier never rates the customer. Nobody is rated without agreeing the deal happened: the
-- supplier's yes is their consent, a sale's rule turned round.
--
-- Until now a wanted post could not be agreed at all: its contacts were not recorded (advert_contact_note), the propose door refused
-- it ('wanted'), and every rating door asked for the deal's TAKER, who on a wanted post is the supplier.
--
-- ## What changes
--
--   1. listing_deals.rater_id / rated_id: STORED, generated from the deal's own mode (offer_group, 0561): on a wanted post its owner,
--      the customer, rates its taker, the supplier; on a sale or a rental the taker rates the owner, as before. A new UNIQUE
--      (id, rated_id, rater_id, listing_id) is what listing_reviews_deal_parties now references, so a rating names its deal's rater
--      and rated whichever way round they are; the old one (id, owner_id, taker_id, listing_id), which nothing else references, goes.
--      A generated column is computed after the BEFORE INSERT trigger that writes offer_group (0561), so every new deal is right.
--   2. One rating per post: listing_rated_per_deal('wanted') is false (0558), so listing_reviews_one_per_buyer (listing_id, rater_id)
--      holds it: the customer is the only rater a wanted post has. Unchanged.
--   3. advert_contact_note records a wanted LISTING's supplier (a wanted property is still refused), so its customer may ask them.
--      Chats about wanted listings from before today are recorded once, door-shaped (the supplier, the chat's start).
--   4. listing_deal_propose: the 'wanted' refusal goes for a listing; a wanted post is taken whole (listing_takes_in_part), so one
--      open proposal per post. Its words: «هل لبّيت هذا الطلب؟» «… وأنك لبّيت طلبه. … تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.»
--   5. listing_deal_answer: «تأكيد تلبية طلبك» «أُغلق طلبك «X» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.»; the no: «لم يتم
--      تأكيد تلبية الطلب» «رفض الطرف الآخر تأكيد تلبية «X». لم يُغلق طلبك.». listing_deal_withdraw: «… تأكيد تلبية «X».» (its title,
--      «سحب صاحب الإعلان طلب التأكيد», stays: the customer does own the post). trg_listings_void_deals: «… تأكيد تلبية «X»، لأن الطلب
--      لم يعد معروضًا.». A sale's and a rental's words are unchanged, byte for byte.
--   6. The lock: a wanted post that was met (a confirmed deal of a wanted post on the row) never leaves «تم البيع» again, whoever
--      writes it (listings_met_wish_stays_closed, constraint wish_met; the loader passes, as through every guard here). It keys on the
--      DEAL's mode, so no edit of the post's type escapes it. Delete, pause and a moderator's takedown stay allowed.
--   7. The rating doors ask for the deal's RATER: listing_review_can_write, _asks, _open and _write. _write rates the deal's rated
--      (subject_id = rated_id), locks the rated's account first, and tells the rated, in 0562's words.
--   8. rating_reminders_sweep: the rater is reminded; «… مع البائع؟» for a post wanted to buy, «… مع المؤجّر؟» for one wanted to rent.
--   9. listing_review_reply: the supplier who met a wanted post owns no advert; nameless, they are «أحد المستخدمين» (0562's word).
--  10. listing_deals_rater_confirmed replaces listing_deals_taker_confirmed: the banner's «to rate» list (core deal-tasks.ts) asks by
--      rater now, and that list was the old index's only query.
--
--  11. E17: the block's notice (trg_blocks_tell, live 0528) and the leaving account's (account_delete, live 0539) say a good's deal in
--      its own mode's words: «تأكيد تلبية «X»» for a wanted post, «تأكيد استئجار «X»» for a rental. Both are offrw's; offrw, 9 Dec
--      2026: «(a) yes. Goods restates trg_blocks_tell and account_delete in its own migration, changing only the goods deal words».
--      A sale's, a property's and a visit's words are unchanged, byte for byte.
--
-- GRANTS: replacing a function keeps its grants, but each is restated as live, so the file says who may call.
--
-- Read cost: the lock reads one prefix of listing_deals_listing_taker, only when a good leaves «تم البيع». The rating doors read the
-- same rows as before. The backfill reads the chats about wanted listings once (none on the shared server today).

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 1. Who rates whom, on the deal
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listing_deals
  ADD COLUMN rater_id uuid GENERATED ALWAYS AS (CASE WHEN offer_group = 'wanted' THEN owner_id ELSE taker_id END) STORED,
  ADD COLUMN rated_id uuid GENERATED ALWAYS AS (CASE WHEN offer_group = 'wanted' THEN taker_id ELSE owner_id END) STORED;
ALTER TABLE listing_deals ALTER COLUMN rater_id SET NOT NULL, ALTER COLUMN rated_id SET NOT NULL;
COMMENT ON COLUMN listing_deals.rater_id IS
  '0568 (goods B10, the wanted half): who rates on this deal, from its own mode (offer_group): on a wanted post its owner, the customer, rates the supplier who met it (taker_id); on a sale or a rental the taker rates the owner. listing_reviews_deal_parties holds every rating to it.';
COMMENT ON COLUMN listing_deals.rated_id IS
  '0568 (goods B10, the wanted half): who is rated on this deal, the other party to rater_id: on a wanted post the supplier who met it (taker_id), on a sale or a rental the owner.';

-- The rating's parties are the deal's rater and rated, whichever way round they are (the deal's id alone is the primary key; this
-- exists for the foreign key below).
ALTER TABLE listing_deals ADD CONSTRAINT listing_deals_rating_parties UNIQUE (id, rated_id, rater_id, listing_id);
ALTER TABLE listing_reviews DROP CONSTRAINT listing_reviews_deal_parties;
ALTER TABLE listing_reviews ADD CONSTRAINT listing_reviews_deal_parties FOREIGN KEY (deal_id, subject_id, rater_id, listing_id)
  REFERENCES listing_deals (id, rated_id, rater_id, listing_id) ON DELETE CASCADE;
-- Nothing else references the old one (pg_constraint, read at the build: listing_reviews_deal_parties was its one reader).
ALTER TABLE listing_deals DROP CONSTRAINT listing_deals_parties;

-- The banner's «to rate» list: core deal-tasks.ts myDealTasks, the good branch, as the rater:
--   WHERE d.rater_id = app_account_id() AND d.state = 'confirmed' ORDER BY d.proposed_at DESC, d.id DESC LIMIT $1
-- It replaces listing_deals_taker_confirmed (0426), whose only query that list was.
CREATE INDEX listing_deals_rater_confirmed ON listing_deals (rater_id, proposed_at DESC, id DESC) WHERE state = 'confirmed';
DROP INDEX listing_deals_taker_confirmed;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 2. A wanted post that was met stays closed
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION trg_listings_met_wish_stays_closed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- The loader passes, as through every guard here: no loader writes listing_deals, so it meets no met post.
  IF app_is_etl() THEN RETURN NEW; END IF;
  -- The DEAL's mode (0561's copy), not the row's: an edit of the post's type cannot reopen it.
  IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = NEW.id AND d.state = 'confirmed' AND d.offer_group = 'wanted') THEN
    RAISE EXCEPTION 'a wanted post that was met stays closed: a new need is a new post'
      USING ERRCODE = '23514', CONSTRAINT = 'wish_met';
  END IF;
  RETURN NEW;
END $function$;
COMMENT ON FUNCTION trg_listings_met_wish_stays_closed() IS
  '0568 (goods B10, the wanted half): a wanted post its supplier confirmed meeting (a confirmed deal of a wanted post on the row) never leaves «تم البيع» again, whoever writes it: wish_met. The loader passes. Fired by listings_met_wish_stays_closed.';
REVOKE ALL ON FUNCTION trg_listings_met_wish_stays_closed() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
-- BEFORE the round's reset (listings_sold_round_resets) and the republish's Nafath check (listings_republish_needs_nafath): the
-- name sorts first, so the refusal a met post meets is this one.
CREATE TRIGGER listings_met_wish_stays_closed BEFORE UPDATE OF deal_status ON listings FOR EACH ROW
  WHEN (OLD.deal_status = 'sold' AND NEW.deal_status IS DISTINCT FROM 'sold') EXECUTE FUNCTION trg_listings_met_wish_stays_closed();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 3. A wanted listing's supplier is recorded (live 0413)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.advert_contact_note(p_kind text, p_advert uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  -- A kind or an advert not given names nothing (the property-only version said so with IS DISTINCT FROM).
  IF p_kind IS NULL OR p_advert IS NULL THEN RETURN false; END IF;
  IF p_kind = 'property' THEN
    SELECT l.owner_id INTO owner FROM properties_live l WHERE l.id = p_advert AND l.offer_group <> 'wanted';
  ELSIF p_kind = 'listing' THEN
    -- 0568 (goods B10, the wanted half): a wanted listing too: its customer agrees in the chat with the supplier who met it.
    -- A wanted property is still not recorded (the property door refuses it).
    SELECT l.owner_id INTO owner FROM listings_live l WHERE l.id = p_advert;
  ELSE
    RETURN false;
  END IF;
  IF NOT FOUND OR owner = me THEN RETURN false; END IF;
  INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES (p_kind, p_advert, owner, me)
  ON CONFLICT (kind, advert_id, other_id) DO NOTHING;
  RETURN true;
END $function$;
COMMENT ON FUNCTION advert_contact_note(text, uuid) IS
  'S-A (0396), S-G1 (0413), 0568: the caller contacted this live property or listing that is not theirs: recorded once. A wanted property is not recorded; a wanted listing is (0568, goods B10: its customer agrees in the chat with the supplier who met it). Called by openThreadByAdvert after the thread is open.';
REVOKE ALL ON FUNCTION advert_contact_note(text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION advert_contact_note(text, uuid) TO mokawlon_app;

-- The chats about a wanted listing from before today, recorded once as the door records them: the party who is not its owner (the
-- supplier, who opened the chat from the post), from the chat's start. A listing deleted, or a party who left, records nothing.
INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id, first_at)
SELECT 'listing', l.id, l.owner_id, o.other_id, c.created_at
  FROM conversations c
  JOIN listings l ON l.id = c.advert_id AND l.offer_group = 'wanted' AND l.deleted_at IS NULL
  CROSS JOIN LATERAL (SELECT CASE WHEN c.party_low = l.owner_id THEN c.party_high ELSE c.party_low END AS other_id) o
  JOIN accounts a ON a.id = o.other_id AND a.deleted_at IS NULL
  JOIN accounts w ON w.id = l.owner_id AND w.deleted_at IS NULL
 WHERE c.advert_kind = 'listing' AND l.owner_id IN (c.party_low, c.party_high)
ON CONFLICT (kind, advert_id, other_id) DO NOTHING;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 4. The proposal (live 0561)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listing_deal_propose(p_listing uuid, p_thread uuid, p_quantity numeric DEFAULT NULL::numeric, OUT outcome text, OUT deal_id uuid)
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
  -- 0568 (goods B10, the wanted half): a wanted post is agreed here too: its customer asks the supplier who met it, who
  -- answers as a taker does. It is taken whole (listing_takes_in_part), so one open proposal per post.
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
          -- 0568: a wanted post's words: the supplier met the customer's request, and the yes closes it for good.
          CASE WHEN l.offer_group = 'wanted' THEN 'هل لبّيت هذا الطلب؟' WHEN l.offer_group = 'rent' THEN 'هل استأجرت هذه السلعة؟' ELSE 'هل أخذت هذه السلعة؟' END,
          CASE WHEN l.offer_group = 'wanted'
               THEN 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك لبّيت طلبه. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.'
               WHEN v_q IS NULL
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
COMMENT ON FUNCTION listing_deal_propose(uuid, uuid, numeric) IS
  'S-G1 (0413): the publisher of a live listing proposes a deal to the other party of their thread, who must have contacted THIS listing: a sale or a rental to its taker, a wanted post (0568) to the supplier who met it. Refusals are outcomes and write nothing. 0440: the person named''s account row is taken FOR SHARE before they are read as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.';
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid, numeric) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 5. The answer (live 0561), the withdrawal (live 0561) and the void (live 0561)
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
              -- 0568: a wanted post's: met for good, and its customer may rate the supplier now.
              CASE WHEN d.offer_group = 'wanted' THEN 'تأكيد تلبية طلبك' WHEN d.offer_group = 'rent' THEN 'تأكيد استئجار سلعتك' ELSE 'تأكيد أخذ سلعتك' END,
              CASE WHEN d.offer_group = 'wanted'
                   THEN 'أُغلق طلبك «' || notice_cut(d.listing_title, 40) || '» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.'
                   WHEN d.quantity IS NULL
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
            -- 0568: a wanted post's.
            CASE WHEN d.offer_group = 'wanted' THEN 'لم يتم تأكيد تلبية الطلب' WHEN d.offer_group = 'rent' THEN 'لم يتم تأكيد استئجار السلعة' ELSE 'لم يتم تأكيد أخذ السلعة' END,
            CASE WHEN d.offer_group = 'wanted'
                 THEN 'رفض الطرف الآخر تأكيد تلبية «' || notice_cut(d.listing_title, 40) || '». لم يُغلق طلبك.'
                 WHEN d.quantity IS NULL
                 THEN 'رفض الطرف الآخر تأكيد ' || CASE WHEN d.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(d.listing_title, 40) || '». لم يُغلق الإعلان.'
                 ELSE 'رفض الطرف الآخر تأكيد أخذ ' || v_q || ' من «' || notice_cut(d.listing_title, 40) || '». لم يتغير إعلانك.' END,
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
COMMENT ON FUNCTION listing_deal_answer(uuid, boolean) IS
  'S-G1 (0413): the person named answers. Accept sells the listing (deal_status sold) and tells the publisher; decline tells the publisher; a listing no longer live is voided and refused. 0568: on a wanted post the yes closes it for good (listings_met_wish_stays_closed) and tells its customer, who may rate the supplier now.';
REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;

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
          -- 0568: a wanted post's.
          'لم يعد مطلوبًا منك تأكيد ' || CASE WHEN d.offer_group = 'wanted' THEN 'تلبية' WHEN d.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(d.listing_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_withdraw(uuid) TO mokawlon_app;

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
         -- 0568: a wanted post's (its customer's request left the board).
         'لم يعد مطلوبًا منك تأكيد ' || CASE WHEN v.offer_group = 'wanted' THEN 'تلبية' WHEN v.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END
         || ' «' || notice_cut(v.listing_title, 40) || '»، لأن ' || CASE WHEN v.offer_group = 'wanted' THEN 'الطلب' ELSE 'الإعلان' END || ' لم يعد معروضًا.',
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
-- 6. The rating doors ask for the deal's rater (live 0413, 0558, 0562, 0461)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listing_review_open(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM listing_deals d JOIN listings l ON l.id = d.listing_id
     WHERE d.id = p_deal AND d.state = 'confirmed'
       -- 1. nothing rated on this deal (listing_reviews_one_per_deal), a taken-down rating included: the door's own index;
       AND NOT EXISTS (SELECT 1 FROM listing_reviews r WHERE r.deal_id = d.id)
       -- 2. a rental is rated per deal; any other good once by its buyer: no rating of theirs on it given once for all
       --    (listing_reviews_one_per_buyer, on its own predicate). Another buyer's rating does not count.
       AND (listing_rated_per_deal(l.offer_group)
            OR NOT EXISTS (SELECT 1 FROM listing_reviews r
                            WHERE r.listing_id = d.listing_id AND r.rater_id = d.rater_id AND NOT r.per_deal)))
$function$;
COMMENT ON FUNCTION listing_review_open(uuid) IS
  '0558 (goods PT1d), 0568: may this goods deal still be rated, by its rater (rater_id: its taker; on a wanted post its customer): confirmed, nothing rated on it, and a rental (rated per deal) or no rating by its rater on the good given once for all. The door''s two indexes, asked. Asks nothing of the caller: listing_review_can_write adds that, and the sweep reads it for the rater it reminds. Definers only.';
REVOKE ALL ON FUNCTION listing_review_open(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION public.listing_review_can_write(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM listing_deals d WHERE d.id = p_deal AND d.rater_id = app_account_id())
     AND listing_review_open(p_deal)
$function$;
COMMENT ON FUNCTION listing_review_can_write(uuid) IS
  'S-G1 (0413), 0558, 0568: may the caller rate this goods deal now: they are its rater (its taker; on a wanted post its customer), and listing_review_open (confirmed, nothing rated on it, and a rental or no rating of theirs on the good given once for all). Sees a taken-down rating too: it is the door''s own rule. The chat strip''s button.';
REVOKE ALL ON FUNCTION listing_review_can_write(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_can_write(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.listing_review_asks(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT listing_review_can_write(p_deal)
     AND EXISTS (
       SELECT 1 FROM listing_deals d JOIN listings l ON l.id = d.listing_id
        WHERE d.id = p_deal AND d.rater_id = app_account_id()
          AND (listing_rated_per_deal(l.offer_group)
               -- once by each buyer: only the newest of the buyer's open deals on this good, in the banner's own order
               -- (proposed_at, id), so two takes ask once, and a rating through either closes both.
               OR NOT EXISTS (SELECT 1 FROM listing_deals n
                               WHERE n.listing_id = d.listing_id AND n.rater_id = d.rater_id
                                 AND (n.proposed_at, n.id) > (d.proposed_at, d.id)
                                 AND listing_review_open(n.id))))
$function$;
REVOKE ALL ON FUNCTION listing_review_asks(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_asks(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.listing_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_rated uuid; v_per_deal boolean; my_name text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  -- 0568 (goods B10, the wanted half): the deal's rater (rater_id: a sale's or a rental's taker, a wanted post's customer)
  -- rates its rated (rated_id), whose account is locked first, as the publisher's was.
  SELECT x.listing_id, x.rated_id INTO v_listing, v_rated FROM listing_deals x WHERE x.id = p_deal AND x.rater_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_rated FOR KEY SHARE;
  -- 0558: the listing's mode, read under the lock that orders every rating of this good, decides which index guards this one.
  SELECT listing_rated_per_deal(l.offer_group) INTO v_per_deal FROM listings l WHERE l.id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, body, per_deal)
  VALUES (d.id, d.listing_id, d.rated_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400), v_per_deal)
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- 0562: who rated and how many stars, as a project's rating says, then which good (the owner, 30 Nov 2026: «Name + stars»).
  SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newRating', 'وصلك تقييم جديد',
         my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5 على «' || notice_cut(d.listing_title, 40) || '»',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.rated_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
COMMENT ON FUNCTION listing_review_write(uuid, numeric, text) IS
  'S-G1 (0413), 0568: the rater of a confirmed goods deal rates its rated (rater_id, rated_id): a sale''s or a rental''s taker its publisher, a wanted post''s customer the supplier who met it. Once by each rater for a good, once per deal for a rental (0558, per_deal from the listing it locks); already_rated on either index. The rated is told who rated and the stars (0562; newRating, opens the ratings page).';
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.listing_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r listing_reviews%ROWTYPE; v_text text; v_name text; v_rater uuid;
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
  -- 0568 (goods B10, the wanted half): the supplier who met a wanted post owns no advert; nameless, they are «أحد المستخدمين»,
  -- as a nameless rater is (0562).
  SELECT coalesce(nullif(app_trim(name), ''),
                  CASE WHEN (SELECT x.offer_group FROM listing_deals x WHERE x.id = r.deal_id) = 'wanted' THEN 'أحد المستخدمين' ELSE 'صاحب الإعلان' END)
    INTO v_name FROM accounts WHERE id = me;
  -- 0460: the tap opens THIS rating, its reply under it, on the rated person's ratings page (0450 opened the deal's chat,
  -- whose strip draws the rating and not its reply).
  -- 0461: never to a rater that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newComment', 'رد على تقييمك',
         notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
         'ratingGiven', r.id, me, false
    FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL;
  outcome := 'replied';
END $function$;
COMMENT ON FUNCTION listing_review_reply(uuid, text) IS
  'S-G1 (0413), 0568: the rated party replies once to a goods rating (a publisher, or the supplier who met a wanted post); the rater is told (newComment).';
REVOKE ALL ON FUNCTION listing_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_reply(uuid, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 7. The rating reminder, the good branch (live 0561)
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
    -- 0568 (goods B10, the wanted half): the deal's rater is reminded (a wanted post's customer), of the person who rented to
    -- them («المؤجّر»: a rental, or a post wanted to rent) or sold to them («البائع»).
    (SELECT 'good', d.id, d.rater_id,
            CASE WHEN d.offer_group = 'rent' OR (d.offer_group = 'wanted' AND l.offer_type = 'wantedRent') THEN 'renter' ELSE 'taker' END, -- 0561
            CASE WHEN c.chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(c.chat, d.listing_id),
            notice_cut(coalesce(nullif(app_trim(d.listing_title), ''), 'السلعة'), 40)
       FROM listing_deals d
       JOIN listings l ON l.id = d.listing_id
       JOIN accounts me ON me.id = d.rater_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.rated_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        -- 0558: the deal may still be rated by its taker (listing_review_open), and for a good rated once by each buyer only
        -- their FIRST open deal on it is reminded, in this sweep's own order (answered_at, id): two takes remind once.
        AND listing_review_open(d.id)
        AND (listing_rated_per_deal(l.offer_group)
             OR NOT EXISTS (SELECT 1 FROM listing_deals e
                             WHERE e.listing_id = d.listing_id AND e.rater_id = d.rater_id
                               AND (e.answered_at, e.id) < (d.answered_at, d.id)
                               AND listing_review_open(e.id)))
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'good' AND m.thing_id = d.id AND m.account_id = d.rater_id)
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

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 8. E17: the block's notice (live 0528) and the leaving account's (live 0539), a good's deal in its own mode's words
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_blocks_tell()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- WHAT THE CONTRACTOR'S NOTICE (S11) CALLS A PROJECT THAT HAS NO TEXT: ONE constant. The owner chose «مشروع» on 30 Nov 2026 («1-a», offrw BL5a); until then it was «هذا المشروع», the house's word in `application_decide`'s notices.
  -- (The customer's own notice, S14, says «أحد مشاريعك» for the same case: it is his project; this one is not the contractor's.) A project with text is still «مشروع "…"»; only the fallback changed.
  no_text_ constant text := 'مشروع';
  hire_ uuid; hire_label_ text;
  told_ int := 0; visits_ int := 0; one_application_ uuid; one_request_ uuid; one_label_ text; who_ text;
  reverse_ boolean; closed_ int;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    -- (a) EVERY LOCK FIRST. Both accounts of the pair, in id order: an offer's first send (`quote_send_lock`) and a deal's proposal hold the account of the person acting FOR SHARE before their row exists,
    -- so this waits for them, and the statements after it read what they wrote (READ COMMITTED: a statement of its own each). Then every project holding a pending or hired offer of the pair, either
    -- direction, in id order (0521's statement): a hire or a visit in flight holds its project's row.
    PERFORM 1 FROM accounts a WHERE a.id IN (NEW.blocker_id, NEW.blocked_id) ORDER BY a.id FOR NO KEY UPDATE;
    PERFORM 1 FROM requests q
      WHERE q.id IN (SELECT a.request_id FROM applications a JOIN requests r2 ON r2.id = a.request_id
                      WHERE a.status IN ('pending', 'approved')
                        AND ((r2.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id)
                          OR (r2.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id)))
      ORDER BY q.id FOR NO KEY UPDATE;

    -- (b) THE TWO REFUSALS, before anything is written. The MIRROR first: the contractor hired on a project of the blocked customer's that is still under way (an engagement neither completed nor
    -- cancelled, the project `inProgress` and not deleted; the customer's account not deleted). The label is the project's text only where `request_shown` shows it.
    SELECT r.id, CASE WHEN EXISTS (SELECT 1 FROM request_shown s WHERE s.id = r.id) THEN coalesce(notice_cut(app_trim(r.details), 40), '') ELSE '' END
      INTO hire_, hire_label_
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.contractor_id = NEW.blocker_id AND e.completed_at IS NULL AND e.cancelled_at IS NULL
       AND r.status = 'inProgress' AND r.deleted_at IS NULL AND r.customer_id = NEW.blocked_id
       AND EXISTS (SELECT 1 FROM accounts cu WHERE cu.id = r.customer_id AND cu.deleted_at IS NULL)
     ORDER BY e.hired_at, e.id LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'a contractor cannot block the customer who hired him while the project is under way'
        USING ERRCODE = '23514', CONSTRAINT = 'block_working', DETAIL = json_build_object('projectId', hire_, 'label', hire_label_)::text;
    END IF;
    -- Then rule 3: the customer blocks the contractor she hired, on her own project, in exactly the state `request_cancel` accepts.
    SELECT r.id, coalesce(notice_cut(app_trim(r.details), 40), '')
      INTO hire_, hire_label_
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.contractor_id = NEW.blocked_id AND e.completed_at IS NULL AND e.cancelled_at IS NULL
       AND r.status = 'inProgress' AND r.deleted_at IS NULL AND r.customer_id = NEW.blocker_id
     ORDER BY e.hired_at, e.id LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'a customer cannot block the contractor of a project under way; cancel the project first'
        USING ERRCODE = '23514', CONSTRAINT = 'block_hired', DETAIL = json_build_object('projectId', hire_, 'label', hire_label_)::text;
    END IF;

    -- (c) THE WRITES. Rule 2: the customer's block ends the blocked contractor's pending offers on the blocker's projects, closed for good. One statement: the offers' state is read before the update
    -- (whether a visit was live), the contractor is told once per offer on a project he may read (`request_shown`), with no actor, and the count and the visit clause the customer's one notice needs come out of it.
    WITH was AS (
      SELECT a.id, a.request_id, a.visit_status IN ('proposed', 'confirmed') AS live
        FROM applications a JOIN requests r ON r.id = a.request_id
       WHERE r.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id AND a.status = 'pending'),
    ended AS (
      UPDATE applications a
         SET status = 'rejected', decided_at = now(), closed_by_block_at = now(),
             visit_status = CASE WHEN w.live THEN 'none'::visit_status ELSE a.visit_status END
        FROM was w
       WHERE a.id = w.id AND a.status = 'pending'
      RETURNING a.id AS application_id, a.request_id, w.live),
    shown AS (
      SELECT e.application_id, e.request_id, e.live, r.details, r.poster_first_name
        FROM ended e JOIN requests r ON r.id = e.request_id
       WHERE EXISTS (SELECT 1 FROM request_shown s WHERE s.id = r.id)),
    told AS (
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
      SELECT NEW.blocked_id, 'applicationUpdate', 'تم إلغاء عرضك بسبب الحظر',
             'تم إلغاء عرضك على '
               || CASE WHEN nullif(notice_cut(app_trim(s.details), 40), '') IS NULL THEN no_text_ ELSE 'مشروع "' || notice_cut(app_trim(s.details), 40) || '"' END
               || ' بسبب حظر ' || notice_first_name(s.poster_first_name) || ' لك'
               || CASE WHEN s.live THEN '، وأُلغيت المعاينة' ELSE '' END
               || '، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع',
             'request', s.request_id, NULL, true, s.application_id
        FROM shown s
      RETURNING 1)
    SELECT count(*)::int, count(*) FILTER (WHERE live)::int, (array_agg(application_id ORDER BY application_id))[1], (array_agg(request_id ORDER BY application_id))[1]
      INTO told_, visits_, one_application_, one_request_
      FROM shown;
    -- The customer, who acted, is told ONCE for the whole block, with no actor (so it is not hidden from him by his own block).
    IF told_ > 0 THEN
      SELECT coalesce(nullif(app_trim(c.name), ''), 'أحد المستخدمين') INTO who_ FROM accounts c WHERE c.id = NEW.blocked_id;
      IF told_ = 1 THEN
        SELECT nullif(notice_cut(app_trim(r.details), 40), '') INTO one_label_ FROM requests r WHERE r.id = one_request_;
        INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
        VALUES (NEW.blocker_id, 'applicationUpdate', 'تم إلغاء عرض بسبب الحظر',
                'تم إلغاء عرض ' || who_ || ' على ' || CASE WHEN one_label_ IS NULL THEN 'أحد مشاريعك' ELSE 'مشروع "' || one_label_ || '"' END
                  || ' بسبب حظرك لهذا الحساب' || CASE WHEN visits_ > 0 THEN '، وأُلغيت المعاينة' ELSE '' END
                  || '. لن يعود العرض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذا المشروع مرة أخرى',
                'request', one_request_, NULL, true, one_application_);
      ELSE
        INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
        VALUES (NEW.blocker_id, 'applicationUpdate', 'تم إلغاء عروض بسبب الحظر',
                'تم إلغاء عروض ' || who_ || ' على مشاريعك بسبب حظرك لهذا الحساب' || CASE WHEN visits_ > 0 THEN '، وأُلغيت المعاينات' ELSE '' END
                  || '. لن تعود العروض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذه المشاريع مرة أخرى',
                'myRequests', NULL, true);
      END IF;
    END IF;

    -- The contractor's block (the owner, 28 Nov, 1a = a): his own pending offers on the blocked customer's projects are WITHDRAWN as if he pulled them (no withdrawal meter), and the customer is told
    -- in `application_withdraw`'s words, with no actor, once per offer.
    WITH was AS (
      SELECT a.id, a.request_id, a.visit_status IN ('proposed', 'confirmed') AS live
        FROM applications a JOIN requests r ON r.id = a.request_id
       WHERE r.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id AND a.status = 'pending'),
    gone AS (
      UPDATE applications a
         SET status = 'withdrawn', withdrawn_at = now(),
             visit_status = CASE WHEN w.live THEN 'none'::visit_status ELSE a.visit_status END
        FROM was w
       WHERE a.id = w.id AND a.status = 'pending'
      RETURNING a.id AS application_id, a.request_id, w.live)
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    SELECT r.customer_id, 'applicationUpdate', 'تم سحب أحد العروض',
           'تم سحب عرض ' || coalesce(nullif(app_trim(c.name), ''), 'أحد المستخدمين') || ' على طلبك'
             || CASE WHEN g.live THEN ' وأُلغيت المعاينة' ELSE '' END,
           'request', g.request_id, NULL, true, g.application_id
      FROM gone g JOIN requests r ON r.id = g.request_id JOIN accounts c ON c.id = NEW.blocker_id
     WHERE r.deleted_at IS NULL AND r.customer_id <> NEW.blocker_id;

    -- 0521 (case 5.3): A BLOCK ENDS EVERY LIVE VISIT BETWEEN THE PAIR that is still live: what the two statements above did not close, a hired offer of a completed or cancelled project.
    UPDATE applications a SET visit_status = 'none'
      FROM requests r2
     WHERE r2.id = a.request_id AND a.status IN ('pending', 'approved') AND a.visit_status IN ('proposed', 'confirmed')
       AND ((r2.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id)
         OR (r2.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id));

    -- Q3 (a): the open «تم الاتفاق؟» proposals between the pair, on a property or a good, are VOIDED as `account_delete` voids them (0435); 0520's trigger on the state change reads the proposal's notice
    -- and wakes the chat. Only the person who was BLOCKED is told, once per ad, in neutral words: the owner of the ad when the buyer blocked him (S25), the buyer when the owner did (S26).
    WITH vp AS (
      UPDATE property_deals d SET state = 'voided', answered_at = now()
       WHERE d.state = 'proposed'
         AND ((d.owner_id = NEW.blocker_id AND d.taker_id = NEW.blocked_id) OR (d.owner_id = NEW.blocked_id AND d.taker_id = NEW.blocker_id))
      RETURNING d.owner_id, d.property_id AS advert_id, d.property_title AS title, 'property'::notification_target AS kind,
                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat, NULL::text AS mode),
    vl AS (
      UPDATE listing_deals d SET state = 'voided', answered_at = now()
       WHERE d.state = 'proposed'
         AND ((d.owner_id = NEW.blocker_id AND d.taker_id = NEW.blocked_id) OR (d.owner_id = NEW.blocked_id AND d.taker_id = NEW.blocker_id))
      RETURNING d.owner_id, d.listing_id AS advert_id, d.listing_title AS title, 'listing'::notification_target AS kind,
                deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat, d.offer_group AS mode),
    v AS (
      SELECT owner_id, advert_id, title, kind, chat, mode FROM vp
      UNION ALL
      SELECT owner_id, advert_id, title, kind, chat, mode FROM vl)
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
    SELECT NEW.blocked_id, 'system', 'أُلغي طلب التأكيد',
           -- 0568 (goods B10, E17): a good's deal in its own mode's words (0561's copy on the deal): «تلبية» for a wanted post,
           -- «استئجار» for a rental. A sale's and a property's (mode NULL) are unchanged, byte for byte.
           CASE WHEN v.owner_id = NEW.blocked_id
                THEN 'أُلغي طلب تأكيد ' || CASE v.mode WHEN 'wanted' THEN 'تلبية' WHEN 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.'
                ELSE 'لم يعد مطلوبًا منك تأكيد ' || CASE v.mode WHEN 'wanted' THEN 'تلبية' WHEN 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(v.title, 40) || '».' END,
           CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target WHEN v.owner_id = NEW.blocked_id THEN v.kind END,
           CASE WHEN v.chat IS NOT NULL THEN v.chat WHEN v.owner_id = NEW.blocked_id THEN v.advert_id END,
           CASE WHEN v.chat IS NULL AND v.owner_id <> NEW.blocked_id THEN 'myChats'::notification_place END,
           NULL, true
      FROM v
     ORDER BY v.kind, v.advert_id;

    -- 0467's anonymous notice: ONLY when no offer notice went to the blocked person above (a contractor told of an ended offer is not also told «تم حظرك»).
    IF told_ = 0 THEN
      INSERT INTO notifications (account_id, type, title, body, by_system)
      VALUES (NEW.blocked_id, 'system', 'تم حظرك',
              'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.', true);
    END IF;
  ELSE
    -- A LIFT writes ONE notice and updates nothing. «ويمكنكما التواصل من جديد» is false while the OTHER direction's block stands, so it is asked first; then, independently, the receiver
    -- who is the contractor of an offer a block ended on the lifter's projects is told that offer does not return (one, or several).
    reverse_ := EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = OLD.blocked_id AND b.blocked_id = OLD.blocker_id);
    -- ONE «told» predicate (the plan's L3): an offer on a project the receiver may not read (taken down, deleted, its customer hidden) was ended and TOLD NOBODY by the block (B9), so the lift does not name it either (`request_shown`, as rule 2's notices).
    SELECT count(*)::int INTO closed_
      FROM (SELECT 1 FROM applications a JOIN requests r ON r.id = a.request_id
             WHERE r.customer_id = OLD.blocker_id AND a.contractor_id = OLD.blocked_id AND a.closed_by_block_at IS NOT NULL
               AND EXISTS (SELECT 1 FROM request_shown s WHERE s.id = r.id) LIMIT 2) x;
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (OLD.blocked_id, 'system', 'أُلغي حظرك',
            CASE WHEN reverse_ THEN 'ألغى أحد المستخدمين حظرك.' ELSE 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.' END
              || CASE WHEN closed_ = 0 THEN '' WHEN closed_ = 1 THEN ' أما العرض الذي أُلغي بسبب الحظر فلا يعود.' ELSE ' أما العروض التي أُلغيت بسبب الحظر فلا تعود.' END,
            true);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_blocks_tell() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION public.account_delete(p_account uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subject accounts%ROWTYPE; ended_ uuid[] := '{}';
BEGIN
  -- Self-service, as before: removing somebody else's account is a suspension.
  IF NOT app_is_etl() AND app_account_id() IS DISTINCT FROM p_account THEN
    RAISE EXCEPTION 'an account is deleted by the person who owns it'
      USING ERRCODE = '42501';
  END IF;

  -- `accounts` first, the lock order every account path uses.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- Idempotent: B6 answers {done: true}, and a retry is the ordinary case.
  IF subject.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  -- 0428 (NOTIFY-ALL E): the leaver's own quotes. Each one still pending, on any project, is withdrawn as the contractor's own
  -- withdrawal withdraws it (0307): nothing moves a withdrawn quote, so nobody hires it. The customer of each project where one was
  -- withdrawn is told once, while that quote could have been hired: an open project its customer has not withdrawn, a customer still
  -- here. No name and no actor: whoever withdrew it is gone, and the notice is the system's (0398). It stands before 0398's block: a
  -- hire of one of these quotes either waits for this row and reads 'withdrawn', or was made first, and 0398's hires below read it.
  -- 0539 (offrw D, R8; the owner, 6 Dec 2026, «2-a»): a withdrawn quote ENDS ITS LIVE VISIT as the contractor's own withdrawal does (0530: `visit_status` to none, `visit_at` kept, the table's CHECK
  -- needs it), in the same statement, and the notice says so: « وأُلغيت المعاينة» is added to the body only for the project whose withdrawn quote had a live visit (proposed or confirmed).
  -- The old status is read by the UPDATE itself (`RETURNING old.…`, the row version it really changed, so a visit proposed in the same moment is not missed), never by a second read.
  -- The loader's rows keep their source state (0521): `NOT app_is_etl()` stands in the SET and in the answer. The notice carries the quote's id (0530): one quote per project and contractor.
  -- ONE statement: the UPDATE runs to its end whatever the INSERT reads, so in ETL mode (no news) the quotes are withdrawn all the same.
  WITH withdrawn AS (
    UPDATE applications SET status = 'withdrawn', withdrawn_at = now(),
           visit_status = CASE WHEN NOT app_is_etl() AND visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status ELSE visit_status END
     WHERE contractor_id = p_account AND status = 'pending'
    RETURNING id, request_id, NOT app_is_etl() AND old.visit_status IN ('proposed', 'confirmed') AS visit_ended)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system, application_id)
  SELECT r.customer_id, 'applicationUpdate'::notification_type, 'تم سحب أحد العروض',
         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة' || CASE WHEN w.visit_ended THEN ' وأُلغيت المعاينة' ELSE '' END,
         'request'::notification_target, r.id, true, w.id
    FROM withdrawn w
    JOIN requests r ON r.id = w.request_id
    JOIN accounts c ON c.id = r.customer_id AND c.deleted_at IS NULL
   WHERE r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account
     AND NOT app_is_etl()
   ORDER BY r.id;

  -- 0435 (NOTIFY-ALL item 12, G2): the proposals waiting for the leaver's «نعم». Each one still open that names the leaver, on a
  -- property or a good, is voided as a void voids it (0396, 0413): nobody is left to answer it, and its ad is free for another
  -- proposal at once. The publisher of each is told once per ad, by the system, and a tap opens the chat: 0398's words for the other
  -- side of a leaver, and no name. A publisher who has left is not told. The leaver as a PUBLISHER is 0434's: the closing UPDATE of
  -- `accounts` takes their ads off the boards, and the void triggers tell each person named.
  -- 0452: the chat is the one the deal is shown in (deal_conversation, as 0450's void triggers read it), whose room says the
  -- leaver is gone (0442); a pair with no chat keeps the ad, the target until 0452.
  -- ONE statement: both UPDATEs run to their end whatever the INSERT reads, so in ETL mode (no news) the proposals are voided all the same.
  WITH voided_properties AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat, NULL::text AS mode),
  voided_listings AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, listing_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat, offer_group AS mode),
  voided (owner_id, target_type, target_id, title, chat, mode) AS (
    SELECT owner_id, 'property'::notification_target, property_id, property_title, chat, mode FROM voided_properties
    UNION ALL
    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title, chat, mode FROM voided_listings)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT v.owner_id, 'system'::notification_type, 'أُلغي طلب التأكيد',
         -- 0568 (goods B10, E17): a good's deal in its own mode's words (0561's copy on the deal): «تلبية» for a wanted post,
         -- «استئجار» for a rental. A sale's and a property's (mode NULL) are unchanged, byte for byte.
         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد ' || CASE v.mode WHEN 'wanted' THEN 'تلبية' WHEN 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.',
         CASE WHEN v.chat IS NULL THEN v.target_type ELSE 'chat'::notification_target END, coalesce(v.chat, v.target_id), true
    FROM voided v
    JOIN accounts o ON o.id = v.owner_id AND o.deleted_at IS NULL
   WHERE NOT app_is_etl()
   ORDER BY v.target_type, v.target_id;

  -- 0441 (NOTIFY-ALL item 12; the owner, 13 Nov 2026): each case against the leaver that is still open tells its complainant once,
  -- by the system, and a tap opens the case (0375). The complainant is the live account whose phone filed it (0373), never the
  -- leaver. The case does not move. A complainant who leaves tells the respondent nothing (the owner's choice: the register never
  -- says who complained). A case filed in the same moment waits at this account's row (complaint_register, 0441): it is seen
  -- here, or it is filed after this commits, against nobody.
  INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
  SELECT a.id, 'moderation'::notification_type, 'تحديث على الشكوى ' || chr(8294) || c.case_number || chr(8297),
         'لم يعد الحساب الذي قدّمت الشكوى بحقه متاحًا على المنصة، والشكوى ما زالت قائمة.', true, 'complaint'::notification_place, c.id
    FROM complaints c
    JOIN complaint_statuses s ON s.status = c.status AND s.is_open
    JOIN accounts a ON a.phone = c.complainant_phone AND a.deleted_at IS NULL AND a.id <> p_account
   WHERE c.against_id = p_account
     AND NOT app_is_etl()
   ORDER BY c.id;

  -- 0398 (NOTIFY-ALL C): whoever this leaves mid-way is told, in this transaction, BEFORE the projects are closed, because the
  -- quotes are read as they stand now. The retry above has returned already, so it tells nobody twice. The loader writes
  -- history, not news (0393, 0301): in ETL mode none of this runs, and the projects are closed all the same.
  IF NOT app_is_etl() THEN
    -- The account is locked above; its open projects are locked now, in id order, so a door that locks a project (a decision,
    -- a reopen) waits for this one and then finds it closed, and the set told is the set closed.
    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;
    -- 0539 (offrw D, R8; the owner, 6 Dec 2026, «2-a»): the projects are closed below, and a pending quote on a closed project ends its LIVE VISIT (`visit_status` to none, `visit_at` kept) as a closing ends
    -- it everywhere (0521). The projects are locked above and the quotes by this statement (the house order); the status is read by the UPDATE on the row it changes, and the ids it ended are kept for the
    -- notice below. A hired quote is not named here (a project with a hire is under way, not open); a declined visit or none stays as it is.
    WITH e AS (
      UPDATE applications o SET visit_status = 'none'
        FROM requests r
       WHERE r.id = o.request_id AND r.customer_id = p_account AND r.status = 'open'
         AND o.status = 'pending' AND o.visit_status IN ('proposed', 'confirmed')
      RETURNING o.id)
    SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
    -- ONE notice per contractor however many of these projects they quoted on. A pending quote only (a rejected, withdrawn or
    -- hired one has been answered), on a project still shown (not withdrawn), to an account that can read it. It opens
    -- «عروضي» (0452: `myOffers`, 0451), the contractor's own quotes, where each stays listed: the project is hidden from them now.
    -- 0539: « وأُلغيت المعاينة» is added when exactly one of that contractor's visits ended just above, « وأُلغيت المعاينات» when two or more did, nothing when none did (the owner's words, 0521 and 0533).
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT q.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN q.projects = 1 THEN 'تم إغلاق الطلب' ELSE 'تم إغلاق الطلبات' END,
           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END
             || CASE WHEN q.visits = 1 THEN ' وأُلغيت المعاينة' WHEN q.visits > 1 THEN ' وأُلغيت المعاينات' ELSE '' END,
           'myOffers'::notification_place, true
      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects, count(DISTINCT o.id) FILTER (WHERE o.id = ANY (ended_)) AS visits
              FROM applications o
              JOIN requests r ON r.id = o.request_id
              JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
             WHERE r.customer_id = p_account AND r.status = 'open' AND r.deleted_at IS NULL
               AND o.status = 'pending' AND o.contractor_id <> p_account
             GROUP BY o.contractor_id) q;
    -- And the other side of each live hire, in the words a suspension uses too.
    PERFORM account_away_tells_hires(p_account);
  END IF;

  UPDATE requests SET status = 'closed'
   WHERE customer_id = p_account AND status = 'open';

  UPDATE sessions SET revoked_at = now(), revoked_reason = 'deleted'
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE push_tokens SET dead_at = now(), dead_reason = 'account deleted'
   WHERE account_id = p_account AND dead_at IS NULL;

  UPDATE moderators SET revoked_at = now()
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE accounts SET deleted_at = now(), updated_at = now()
   WHERE id = p_account;
END $function$;
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
