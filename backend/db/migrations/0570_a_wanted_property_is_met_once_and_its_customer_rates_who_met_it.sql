-- Up Migration
-- منصة مقاولون — 0570 (pathwalk, WANTEDPROP WP1): a wanted property is met once, through the chat, and its customer rates the person who met it.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 9 Dec 2026 ~18:39 Riyadh, first-hand to goods (owner-answers-2026-12-09, the goods evening entry): «3-a wanted
-- propterties like wanted goods the customer rates the supplier», routed to pathwalk (property deals and pages, the 27 Nov rule).
-- A «مطلوب للشراء» / «مطلوب للإيجار» property post is the CUSTOMER's. People answer it in the chat. The customer asks ONE of them
-- «تم الاتفاق؟»; that person confirms or refuses. The yes closes the post FOR GOOD, and the customer rates that person once. That
-- person never rates the customer. Nobody is rated without agreeing the deal happened: the yes is their consent. It is goods' 0568,
-- rule for rule (goods/wanted PLAN v3, the owner's go), for a property; plan: pathwalk/wantedprop/PLAN.md.
--
-- Until now a wanted property could not be agreed at all: its contacts were not recorded (advert_contact_note), the propose door
-- refused it ('wanted'), and every rating door asked for the deal's TAKER, who on a wanted post is the person who met it.
--
-- ## What changes
--
--   1. property_deals.offer_group: the property's group when the deal was written, copied by a BEFORE INSERT trigger as
--      listing_deals' is (0561), backfilled from the properties. The deal's own copy, so no later change of the post can change
--      what the deal was.
--   2. property_deals.rater_id / rated_id: STORED, generated from it: on a wanted post its owner, the customer, rates its taker;
--      otherwise the taker rates the owner, as before. property_reviews_deal_parties (its name kept: 0402's tests refuse by it) now
--      references the new UNIQUE (id, rated_id, rater_id, property_id); the old property_deals_parties, which nothing else
--      references, goes. One rating per property is unchanged (property_reviews_one_per_property): a wanted post has one rater.
--   3. property_deals_rater_confirmed replaces property_deals_taker_confirmed: the banner's «to rate» list (core deal-tasks.ts)
--      asks by rater, and that list was the old index's only query.
--   4. The lock: a wanted property that was met (a confirmed deal of a wanted post on the row) never leaves «مغلق» again, whoever
--      writes it (properties_met_wish_stays_closed, constraint wish_met; the loader passes). It keys on the DEAL's mode.
--   5. advert_contact_note records a wanted property's contact; chats about wanted properties from before are recorded once,
--      door-shaped.
--   6. property_deal_propose: the 'wanted' refusal goes. A wanted post's words: «هل لبّيت هذا الطلب؟» «… وأنك لبّيت طلبه. …
--      تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.» (goods' words, 0568).
--   7. property_deal_answer / _withdraw, trg_properties_void_deals: a wanted post's words, goods'. A sale's, a rental's and a
--      partnership's words are unchanged, byte for byte.
--   8. property_review_can_write and _write ask for the deal's RATER; _write rates the deal's rated (subject_id = rated_id), locks the
--      rated's account first, and tells the rated in 0562's words.
--   9. property_review_reply: the person who met a wanted post owns no advert; nameless, they are «أحد المستخدمين» (goods', 0568).
--  10. rating_reminders_sweep, the property branch: the rater is reminded; «… مع البائع؟» for a post wanted to buy, «… مع
--      المؤجّر؟» for one wanted to rent; «… مع المعلن؟» otherwise, as before.
--  11. trg_blocks_tell and account_delete: a wanted property's deal in goods' wish words (mode 'wanted'); every other property deal
--      keeps mode NULL, so its words are unchanged, byte for byte (a property rental is NOT given goods' «استئجار»).
--
-- GRANTS: replacing a function keeps its grants, but each is restated as live, so the file says who may call.
--
-- Read cost: the lock reads one probe of property_deals_property_taker's leading column, only when a property leaves «مغلق». The
-- rating doors read the same rows as before. The backfill reads the chats about wanted properties once.

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 1. The deal's own copy of its post's group
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE property_deals ADD COLUMN offer_group text;
UPDATE property_deals d SET offer_group = p.offer_group FROM properties p WHERE p.id = d.property_id;
ALTER TABLE property_deals ALTER COLUMN offer_group SET NOT NULL;
ALTER TABLE property_deals ADD CONSTRAINT property_deals_offer_group_check CHECK (offer_group IN ('sale', 'rent', 'wanted', 'other'));
COMMENT ON COLUMN property_deals.offer_group IS
  '0570 (pathwalk, wanted properties): the property''s group when this deal was written (properties.offer_group), copied by trg_property_deals_mode as property_title is, so a later change of the post cannot change what the deal was. rater_id / rated_id are generated from it.';

CREATE FUNCTION trg_property_deals_mode()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Always the property's, whatever the caller wrote: one source for every path. The foreign key guarantees the row.
  NEW.offer_group := (SELECT p.offer_group FROM properties p WHERE p.id = NEW.property_id);
  RETURN NEW;
END $function$;
COMMENT ON FUNCTION trg_property_deals_mode() IS
  '0570 (pathwalk, wanted properties): a new property deal copies its property''s group (properties.offer_group) into property_deals.offer_group, overwriting any value the INSERT named.';
REVOKE ALL ON FUNCTION trg_property_deals_mode() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER property_deals_mode BEFORE INSERT ON property_deals FOR EACH ROW EXECUTE FUNCTION trg_property_deals_mode();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 2. Who rates whom, on the deal
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE property_deals
  ADD COLUMN rater_id uuid GENERATED ALWAYS AS (CASE WHEN offer_group = 'wanted' THEN owner_id ELSE taker_id END) STORED,
  ADD COLUMN rated_id uuid GENERATED ALWAYS AS (CASE WHEN offer_group = 'wanted' THEN taker_id ELSE owner_id END) STORED;
ALTER TABLE property_deals ALTER COLUMN rater_id SET NOT NULL, ALTER COLUMN rated_id SET NOT NULL;
COMMENT ON COLUMN property_deals.rater_id IS
  '0570 (pathwalk, wanted properties): who rates on this deal, from its own group (offer_group): on a wanted post its owner, the customer, rates the person who met it (taker_id); otherwise the taker rates the owner. property_reviews_deal_parties binds a rating to it.';
COMMENT ON COLUMN property_deals.rated_id IS
  '0570 (pathwalk, wanted properties): who is rated on this deal, the other party to rater_id: on a wanted post the person who met it (taker_id), otherwise the owner.';

-- The rating's parties are the deal's rater and rated, whichever way round they are (the deal's id alone is the primary key; this
-- exists for the foreign key below, whose NAME is kept: 0402's tests refuse by it).
ALTER TABLE property_deals ADD CONSTRAINT property_deals_rating_parties UNIQUE (id, rated_id, rater_id, property_id);
ALTER TABLE property_reviews DROP CONSTRAINT property_reviews_deal_parties;
ALTER TABLE property_reviews ADD CONSTRAINT property_reviews_deal_parties FOREIGN KEY (deal_id, subject_id, rater_id, property_id)
  REFERENCES property_deals (id, rated_id, rater_id, property_id) ON DELETE CASCADE;
-- Nothing else references the old one (pg_constraint, read at the build: property_reviews_deal_parties was its one reader).
ALTER TABLE property_deals DROP CONSTRAINT property_deals_parties;

-- The banner's «to rate» list: core deal-tasks.ts myDealTasks, the property branch, as the rater:
--   WHERE d.rater_id = app_account_id() AND d.state = 'confirmed' ORDER BY d.proposed_at DESC, d.id DESC LIMIT $1
-- It replaces property_deals_taker_confirmed (0410), whose only query that list was.
CREATE INDEX property_deals_rater_confirmed ON property_deals (rater_id, proposed_at DESC, id DESC) WHERE state = 'confirmed';
DROP INDEX property_deals_taker_confirmed;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 3. A wanted property that was met stays closed
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION trg_properties_met_wish_stays_closed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- The loader passes, as through every guard here: no loader writes property_deals, so it meets no met post.
  IF app_is_etl() THEN RETURN NEW; END IF;
  -- The DEAL's group (its own copy), not the row's.
  IF EXISTS (SELECT 1 FROM property_deals d WHERE d.property_id = NEW.id AND d.state = 'confirmed' AND d.offer_group = 'wanted') THEN
    RAISE EXCEPTION 'a wanted property that was met stays closed: a new need is a new post'
      USING ERRCODE = '23514', CONSTRAINT = 'wish_met';
  END IF;
  RETURN NEW;
END $function$;
COMMENT ON FUNCTION trg_properties_met_wish_stays_closed() IS
  '0570 (pathwalk, wanted properties): a wanted property its taker confirmed meeting (a confirmed deal of a wanted post on the row) never leaves «مغلق» again, whoever writes it: wish_met. The loader passes. Fired by properties_met_wish_stays_closed.';
REVOKE ALL ON FUNCTION trg_properties_met_wish_stays_closed() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
-- Its name sorts first among properties' BEFORE UPDATE triggers (properties_publish, properties_republish_needs_nafath, …), so the
-- refusal a met post meets is this one.
CREATE TRIGGER properties_met_wish_stays_closed BEFORE UPDATE OF deal_status ON properties FOR EACH ROW
  WHEN (OLD.deal_status = 'closed' AND NEW.deal_status IS DISTINCT FROM 'closed') EXECUTE FUNCTION trg_properties_met_wish_stays_closed();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 4. A wanted property's contact is recorded (live 0568)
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
    -- 0570 (pathwalk, wanted properties): a wanted property too: its customer agrees in the chat with the person who met it.
    SELECT l.owner_id INTO owner FROM properties_live l WHERE l.id = p_advert;
  ELSIF p_kind = 'listing' THEN
    -- 0568 (goods B10, the wanted half): a wanted listing too: its customer agrees in the chat with the supplier who met it.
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
  'S-A (0396), S-G1 (0413), 0568, 0570: the caller contacted this live property or listing that is not theirs: recorded once. A wanted post of either kind is recorded: its customer agrees in the chat with the person who met it.';
REVOKE ALL ON FUNCTION advert_contact_note(text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION advert_contact_note(text, uuid) TO mokawlon_app;

-- The chats about a wanted property from before today, recorded once as the door records them: the party who is not its owner (who
-- opened the chat from the post), from the chat's start. A property deleted, or a party who left, records nothing.
INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id, first_at)
SELECT 'property', p.id, p.owner_id, o.other_id, c.created_at
  FROM conversations c
  JOIN properties p ON p.id = c.advert_id AND p.offer_group = 'wanted' AND p.deleted_at IS NULL
  CROSS JOIN LATERAL (SELECT CASE WHEN c.party_low = p.owner_id THEN c.party_high ELSE c.party_low END AS other_id) o
  JOIN accounts a ON a.id = o.other_id AND a.deleted_at IS NULL
  JOIN accounts w ON w.id = p.owner_id AND w.deleted_at IS NULL
 WHERE c.advert_kind = 'property' AND p.owner_id IN (c.party_low, c.party_high)
ON CONFLICT (kind, advert_id, other_id) DO NOTHING;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 5. The proposal (live 0520)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.property_deal_propose(p_property uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); p properties%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid; v_notice uuid;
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
  -- 0570 (pathwalk, wanted properties): a wanted post too (the owner, 9 Dec 2026, «3-a»): its customer asks the person who met it.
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
  -- 0520: the proposal's own notice is NAMED before either row is written, and the deal holds it: when the deal stops being
  -- proposed, however it stops, the trigger on the deal reads that one notice (and no other) as read.
  v_notice := uuidv7();
  INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, proposal_notice_id)
  VALUES (p_property, me, taker, v_title, v_notice) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'property', p_property);
  INSERT INTO notifications (id, account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (v_notice, taker, 'dealProposed',
          -- 0570: a wanted post in goods' words (0568): the person asked met the customer's need, and the yes lets the customer rate them.
          CASE WHEN p.offer_group = 'wanted' THEN 'هل لبّيت هذا الطلب؟' ELSE 'هل أخذت هذا العقار؟' END,
          CASE WHEN p.offer_group = 'wanted'
            THEN 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك لبّيت طلبه. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.'
            ELSE 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.' END,
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 6. The answer, the withdrawal and the void (live 0454)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.property_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- 0570: a wanted post closes for good, and its customer may rate now (goods' words, 0568).
    VALUES (d.owner_id, 'dealConfirmed', CASE WHEN d.offer_group = 'wanted' THEN 'تأكيد تلبية طلبك' ELSE 'تأكيد أخذ عقارك' END,
            CASE WHEN d.offer_group = 'wanted'
              THEN 'أُغلق طلبك «' || notice_cut(d.property_title, 40) || '» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.'
              ELSE 'أُغلق إعلان «' || notice_cut(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.' END,
            CASE WHEN v_chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(v_chat, d.property_id), me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE property_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', CASE WHEN d.offer_group = 'wanted' THEN 'لم يتم تأكيد تلبية الطلب' ELSE 'لم يتم تأكيد أخذ العقار' END,
            CASE WHEN d.offer_group = 'wanted'
              THEN 'رفض الطرف الآخر تأكيد تلبية «' || notice_cut(d.property_title, 40) || '». لم يُغلق طلبك.'
              ELSE 'رفض الطرف الآخر تأكيد أخذ «' || notice_cut(d.property_title, 40) || '». لم يُغلق الإعلان.' END,
            CASE WHEN v_chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(v_chat, d.property_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION property_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_answer(uuid, boolean) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.property_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
          -- 0570: a wanted post's in goods' words (0568); the title stays: the customer does own the post.
          'لم يعد مطلوبًا منك تأكيد ' || CASE WHEN d.offer_group = 'wanted' THEN 'تلبية' ELSE 'أخذ' END || ' «' || notice_cut(d.property_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $function$;
REVOKE ALL ON FUNCTION property_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_withdraw(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.trg_properties_void_deals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- 0450: the tap opens the chat each deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  WITH voided AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE property_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, property_title, offer_group, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat
  )
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         -- 0570: a wanted post's in goods' words (0568).
         CASE WHEN v.offer_group = 'wanted'
           THEN 'لم يعد مطلوبًا منك تأكيد تلبية «' || notice_cut(v.property_title, 40) || '»، لأن الطلب لم يعد معروضًا.'
           ELSE 'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.property_title, 40) || '»، لأن الإعلان لم يعد معروضًا.' END,
         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,
         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_properties_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 7. The rating doors ask for the deal's rater (live 0406, 0461, 0562)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.property_review_can_write(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM property_deals d
     WHERE d.id = p_deal AND d.rater_id = app_account_id() AND d.state = 'confirmed'
       AND NOT EXISTS (SELECT 1 FROM property_reviews r
                        WHERE r.property_id = d.property_id))
$function$;
COMMENT ON FUNCTION property_review_can_write(uuid) IS
  'S-B (0402), 0406, 0570: whether the caller is this confirmed deal''s RATER (its taker, or a wanted post''s customer) and the property has no rating yet.';
REVOKE ALL ON FUNCTION property_review_can_write(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_can_write(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.property_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_rated uuid; my_name text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  -- Only the deal's RATER (0570: its taker, or a wanted post's customer), and ONE answer for not-yours and not-there.
  SELECT x.property_id, x.rated_id INTO v_property, v_rated FROM property_deals x WHERE x.id = p_deal AND x.rater_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST, then the ad's row, then the deal's (0406: the rated's own deletion takes `accounts` first).
  PERFORM 1 FROM accounts WHERE id = v_rated FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.property_id, d.rated_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- The rated is told (0570: the owner, or the person who met a wanted post), and the tap opens their ratings page (0409) on THIS review, whose id it carries (0458).
  -- 0562: who rated and how many stars, as a project's rating says (review_write, 0462's name), then which advert (the owner,
  -- 30 Nov 2026: «Name + stars»).
  SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name FROM accounts WHERE id = me;
  -- 0461: never to an account that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'propertyRated', 'وصلك تقييم جديد',
         my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5 على «' || notice_cut(d.property_title, 40) || '»',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.rated_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
COMMENT ON FUNCTION property_review_write(uuid, numeric, text) IS
  'S-B (0402), 0406, 0562, 0570: the deal''s RATER (its taker, or a wanted post''s customer) rates its RATED once per property; the rated is told who rated and how many stars.';
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.property_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r property_reviews%ROWTYPE; v_text text; v_name text;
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
  -- 0570 (pathwalk, wanted properties): the person who met a wanted post owns no advert; nameless, they are «أحد المستخدمين»,
  -- as goods' (0568).
  SELECT coalesce(nullif(app_trim(name), ''),
                  CASE WHEN (SELECT x.offer_group FROM property_deals x WHERE x.id = r.deal_id) = 'wanted' THEN 'أحد المستخدمين' ELSE 'صاحب الإعلان' END)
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
REVOKE ALL ON FUNCTION property_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_reply(uuid, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 8. The rating reminder, the property branch (live 0568)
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
    -- 0570 (pathwalk, wanted properties): the deal's rater is reminded (a wanted post's customer), of the person who sold to them
    -- («البائع»: a post wanted to buy) or rented to them («المؤجّر»: wanted to rent); otherwise of the publisher, as before.
    (SELECT 'property', d.id, d.rater_id, CASE WHEN d.offer_group = 'wanted' THEN p.offer_type ELSE 'taker' END,
            CASE WHEN c.chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(c.chat, d.property_id),
            notice_cut(coalesce(nullif(app_trim(d.property_title), ''), 'العقار'), 40)
       FROM property_deals d
       JOIN properties p ON p.id = d.property_id
       JOIN accounts me ON me.id = d.rater_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.rated_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM property_reviews r WHERE r.property_id = d.property_id)
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'property' AND m.thing_id = d.id AND m.account_id = d.rater_id)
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
               THEN 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع '
                    || CASE d.role WHEN 'wantedBuy' THEN 'البائع' WHEN 'wantedRent' THEN 'المؤجّر' ELSE 'المعلن' END || '؟ تقييمك يظهر للجميع ويساعدهم.'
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
-- 9. E17: the block's notice (live 0568) and the leaving account's (live 0568), a wanted property's deal in goods' wish words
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
                -- 0570: a wanted property's deal in goods' wish words; every other property deal keeps NULL (its words unchanged).
                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat,
                CASE WHEN d.offer_group = 'wanted' THEN 'wanted' END AS mode),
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
    -- 0570: a wanted property's deal in goods' wish words; every other property deal keeps NULL (its words unchanged).
    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat,
              CASE WHEN offer_group = 'wanted' THEN 'wanted' END AS mode),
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
