-- منصة مقاولون — S-G1 (the goods deal and the goods rating, the database half): a good is taken through a deal in the chat, as a
-- property is (0396), and the person who took it rates its publisher ONCE PER GOOD (0402, 0406).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 12 Nov 2026: «yes goods too and it will be like property with a button in the chat: did you agree on this or did you sell
-- it to this user; both accept, then the one who buys can rate the one who published, the same as the property», and «rating per
-- project, property, good — not per person … only once per thing».
--
-- WHAT IS HERE, each the property's twin and read against it:
--   advert_contacts  now holds a LISTING's contact too (kind 'listing'): the person named in a goods deal must have contacted
--                    THAT listing through the app, as for a property. advert_contact_note learns the kind.
--   listing_deals    one row per proposal: proposed, then confirmed | declined | withdrawn | voided (the property's state type:
--                    the same five states, so the wire's state set is one set). A confirmed deal SELLS the listing
--                    (deal_status 'sold', which listings_live leaves out), as a confirmed property deal closes the ad.
--   three doors      listing_deal_propose (the publisher), listing_deal_answer (the person named), listing_deal_withdraw.
--   the void         a proposal still open when its listing leaves the live set by a row change is voided in that transaction.
--   listing_reviews  the person named in a confirmed deal rates the publisher, ONCE PER LISTING (a listing sold, reopened and
--                    sold again keeps its one rating, as 0406 has it for a property), and the publisher replies once.
--   account_ratings  a third counter, good_count / good_sum, kept by the same delta trigger.
--
-- WHAT DIFFERS FROM THE PROPERTY, on purpose:
--   * LOCKS: accounts first in EVERY door that writes a notice (0406's order, here from the start): the recipient's account row
--     FOR KEY SHARE, then the listing's row, then the deal's. Since 0412 a deletion, a suspension and the sweep take the account
--     FOR NO KEY UPDATE, which this lock does not wait for, so the deadlock 0406 fixed cannot form as a class; the order stays
--     as the one order every door here keeps, so a holder that ever takes an account FOR UPDATE still finds no listing held.
--   * NOTICES: no new type. dealProposed / dealConfirmed / dealDeclined say «السلعة» where the property's say «العقار»; the
--     confirm and decline notices open the listing (target 'listing'); the withdrawal is `system`, as for a property; the
--     rating's notice is `newRating`, the type a rating already has, and opens the ratings page (0409). The copy names the
--     listing's title only and avoids gendered words.
--   * METERS: the property's own (deal_propose ten an hour and thirty a day per publisher, deal_propose_pair three a day per
--     pair), SHARED: one publisher cannot put more than three deal questions a day in one inbox, property or good.
-- The routes and the wire (the chat's strip, POST /goods/:id/deal, /deals/:id/* for both kinds) are S-G2.

-- Up Migration

-- ---------------------------------------------------------------------------------------------------------------------------------
-- who contacted which listing
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE advert_contacts DROP CONSTRAINT advert_contacts_kind_check1;
ALTER TABLE advert_contacts ADD CONSTRAINT advert_contacts_kind CHECK (kind IN ('property', 'listing'));

-- J2 by advert records the contact, for a property and now for a listing. A wanted advert has no deal, so it records nothing;
-- neither does the caller's own advert or one that is not live.
CREATE OR REPLACE FUNCTION advert_contact_note(p_kind text, p_advert uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    SELECT l.owner_id INTO owner FROM listings_live l WHERE l.id = p_advert AND l.offer_group <> 'wanted';
  ELSE
    RETURN false;
  END IF;
  IF NOT FOUND OR owner = me THEN RETURN false; END IF;
  INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES (p_kind, p_advert, owner, me)
  ON CONFLICT (kind, advert_id, other_id) DO NOTHING;
  RETURN true;
END $$;
COMMENT ON FUNCTION advert_contact_note(text, uuid) IS
  'S-A (0396), S-G1 (0413): the caller contacted this live, non-wanted property or listing that is not theirs: recorded once. Called by openThreadByAdvert after the thread is open.';
REVOKE ALL ON FUNCTION advert_contact_note(text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION advert_contact_note(text, uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- listing_deals
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE listing_deals (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  listing_id    uuid NOT NULL REFERENCES listings ON DELETE CASCADE,
  owner_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  taker_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- The listing's title when it was proposed: the strip and the notices name it, and a SOLD listing is no longer in the live view.
  listing_title text NOT NULL CHECK (length(listing_title) BETWEEN 1 AND 80),
  state         property_deal_state NOT NULL DEFAULT 'proposed',
  proposed_at   timestamptz NOT NULL DEFAULT now(),
  -- When it stopped being open, whichever way. Null exactly while it is proposed.
  answered_at   timestamptz,
  CHECK (owner_id <> taker_id),
  CHECK ((state = 'proposed') = (answered_at IS NULL)),
  -- What a rating references (0402's shape): a deal with its two parties and its listing, by a key and not by a door's behaviour.
  CONSTRAINT listing_deals_parties UNIQUE (id, owner_id, taker_id, listing_id)
);
COMMENT ON TABLE listing_deals IS
  'S-G1 (0413): a goods listing''s publisher proposed «تم الاتفاق مع فلان» and the person named answered. Written by listing_deal_propose, _answer and _withdraw and by the void trigger; the two parties read it.';
-- THE QUERIES THESE SERVE (0396's, for a listing):
--  (1) one open proposal per listing, the door's "is one open" test and the void trigger's UPDATE:
--        WHERE listing_id = $1 AND state = 'proposed'                                 -> listing_deals_one_open
--  (2) the cooldown: WHERE listing_id = $1 AND taker_id = $2 AND state = 'declined' AND answered_at > now() - 24h,
--      and the referencing side of the listing foreign key                             -> listing_deals_listing_taker
--  (3) the strip (S-G2): the deals of one PAIR, newest first, and the referencing side of the owner foreign key:
--        WHERE owner_id = $a AND taker_id = $b ORDER BY proposed_at DESC, id DESC LIMIT 2   -> listing_deals_pair
--  (4) the referencing side of the taker foreign key (DELETE FROM accounts)            -> listing_deals_taker
-- There is no "one confirmed per listing" index, on purpose (0401): a listing sold and reopened can be sold again. What stops a
-- sold listing being confirmed twice is the answer door's live test and the one open proposal.
CREATE UNIQUE INDEX listing_deals_one_open ON listing_deals (listing_id) WHERE state = 'proposed';
CREATE INDEX listing_deals_listing_taker ON listing_deals (listing_id, taker_id, answered_at);
CREATE INDEX listing_deals_pair ON listing_deals (owner_id, taker_id, proposed_at DESC, id DESC);
CREATE INDEX listing_deals_taker ON listing_deals (taker_id);
ALTER TABLE listing_deals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON listing_deals FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON listing_deals TO mokawlon_app;
CREATE POLICY listing_deals_party ON listing_deals FOR SELECT
  USING (owner_id = app_account_id() OR taker_id = app_account_id());

-- THE PUBLISHER PROPOSES. `p_thread` names the person: the other party of the publisher's own thread, who contacted THIS listing.
CREATE FUNCTION listing_deal_propose(p_listing uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); l listings%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_id := NULL;
  SELECT c.party_low, c.party_high INTO lo, hi FROM conversations c WHERE c.id = p_thread;
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  taker := CASE WHEN lo = me THEN hi ELSE lo END;
  -- ACCOUNTS FIRST: the person told below, then the listing's row (the lock order of every door here).
  PERFORM 1 FROM accounts WHERE id = taker FOR KEY SHARE;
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
  IF EXISTS (SELECT 1 FROM listing_deals d
              WHERE d.listing_id = p_listing AND d.taker_id = taker AND d.state = 'declined'
                AND d.answered_at > now() - interval '24 hours') THEN
    outcome := 'declined_recently'; RETURN;
  END IF;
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
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذه السلعة؟',
          'يفيد صاحب «' || left(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          'myChats', me, false);
  outcome := 'proposed';
END $$;
COMMENT ON FUNCTION listing_deal_propose(uuid, uuid) IS
  'S-G1 (0413): the publisher of a live, non-wanted listing proposes a deal to the other party of their thread, who must have contacted THIS listing. Refusals are outcomes and write nothing.';
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid) TO mokawlon_app;

-- THE PERSON NAMED ANSWERS. Accept sells the listing and tells the publisher; decline tells the publisher and leaves the listing.
CREATE FUNCTION listing_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid;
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
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the sale below, finds nothing open to void.
    UPDATE listing_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE listings SET deal_status = 'sold' WHERE id = d.listing_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',
            'أُغلق إعلان «' || left(d.listing_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            'listing', d.listing_id, me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE listing_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ السلعة',
            'رفض الطرف الآخر تأكيد أخذ «' || left(d.listing_title, 40) || '». لم يُغلق الإعلان.',
            'listing', d.listing_id, me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $$;
COMMENT ON FUNCTION listing_deal_answer(uuid, boolean) IS
  'S-G1 (0413): the person named answers. Accept sells the listing (deal_status sold) and tells the publisher; decline tells the publisher; a listing no longer live is voided and refused.';
REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;

-- THE PUBLISHER WITHDRAWS, while it is still open. The person named is told with the existing `system` type.
CREATE FUNCTION listing_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_taker uuid;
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
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.taker_id, 'system', 'سحب صاحب الإعلان طلب التأكيد',
          'لم يعد مطلوبًا منك تأكيد أخذ «' || left(d.listing_title, 40) || '».',
          'myChats', me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $$;
COMMENT ON FUNCTION listing_deal_withdraw(uuid) IS
  'S-G1 (0413): the publisher takes back an open proposal; the person named is told with a system notice. Only the publisher, only while it is proposed.';
REVOKE ALL ON FUNCTION listing_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_withdraw(uuid) TO mokawlon_app;

-- THE VOID: a proposal still open when its listing leaves the live set BY A ROW CHANGE (sold, paused, sent back for review,
-- rejected, deleted, its publisher suspended or deleted). The WHEN is listings_live's own column conditions (0207) read on OLD and
-- NEW, so it fires on the transition out; NO `UPDATE OF` list, for 0396's reason (a BEFORE trigger's change is not in it).
CREATE FUNCTION trg_listings_void_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE listing_deals SET state = 'voided', answered_at = now() WHERE listing_id = NEW.id AND state = 'proposed';
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_listings_void_deals() IS
  'S-G1 (0413): a listing that left the live set voids its open proposal in the same transaction. Fired by listings_void_deals; tells nobody.';
REVOKE ALL ON FUNCTION trg_listings_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER listings_void_deals
  AFTER UPDATE ON listings
  FOR EACH ROW
  WHEN ((OLD.status = 'approved' AND OLD.is_active AND OLD.owner_visible AND OLD.deleted_at IS NULL
         AND OLD.deal_status IN ('available', 'reserved'))
        AND NOT (NEW.status = 'approved' AND NEW.is_active AND NEW.owner_visible AND NEW.deleted_at IS NULL
                 AND NEW.deal_status IN ('available', 'reserved')))
  EXECUTE FUNCTION trg_listings_void_deals();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- listing_reviews and the third counter
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE listing_reviews (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  deal_id     uuid NOT NULL,
  listing_id  uuid NOT NULL,
  -- The publisher (rated) and the person who took the good (rating): both are the deal's, by the composite key below.
  subject_id  uuid NOT NULL,
  rater_id    uuid NOT NULL,
  rate        numeric(2,1) NOT NULL CHECK (rate BETWEEN 1 AND 5 AND (rate * 2) = floor(rate * 2)),
  body        text NOT NULL DEFAULT '' CHECK (length(body) <= 400),
  reply       text CHECK (reply IS NULL OR length(reply) BETWEEN 1 AND 400),
  replied_at  timestamptz,
  written_at  timestamptz NOT NULL DEFAULT now(),
  -- A takedown would be a soft delete, as for `reviews` and property_reviews; no door sets one today.
  deleted_at  timestamptz,
  deleted_by  uuid REFERENCES accounts ON DELETE SET NULL,
  delete_reason text CHECK (delete_reason IS NULL OR length(delete_reason) <= 300),
  CHECK (subject_id <> rater_id),
  CHECK ((reply IS NULL) = (replied_at IS NULL)),
  CONSTRAINT listing_reviews_takedown_actor_needs_a_takedown CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL),
  CONSTRAINT listing_reviews_deal_parties FOREIGN KEY (deal_id, subject_id, rater_id, listing_id)
    REFERENCES listing_deals (id, owner_id, taker_id, listing_id) ON DELETE CASCADE
);
COMMENT ON TABLE listing_reviews IS
  'S-G1 (0413): the person named in a confirmed goods deal rates its publisher, ONCE PER LISTING (owner, 12 Nov 2026: once per thing), and the publisher replies once. Written by listing_review_write and _reply only; the counters follow every change (account_ratings.good_*).';
-- THE QUERIES THESE SERVE:
--  (1) one rating per deal, and the strip's read of a deal's rating: WHERE deal_id = $1  -> listing_reviews_one_per_deal
--      (also the referencing side of the deal key, which begins with deal_id)
--  (2) ONE RATING PER LISTING, ever, and the door's conflict test and the button's question: WHERE listing_id = $1
--                                                                                         -> listing_reviews_one_per_listing
--  (3) the referencing side of the deleter's foreign key                                  -> listing_reviews_deleter
-- (The ratings page's read by subject is S-G2's, with its own index.)
CREATE UNIQUE INDEX listing_reviews_one_per_deal ON listing_reviews (deal_id);
CREATE UNIQUE INDEX listing_reviews_one_per_listing ON listing_reviews (listing_id);
CREATE INDEX listing_reviews_deleter ON listing_reviews (deleted_by) WHERE deleted_by IS NOT NULL;
ALTER TABLE listing_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON listing_reviews FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON listing_reviews TO mokawlon_app;
-- Read as property_reviews is (0402): a live person's ratings are public, a person reads the ones they wrote, a moderator reads all.
CREATE POLICY listing_reviews_read ON listing_reviews FOR SELECT
  USING ((deleted_at IS NULL AND account_is_live(subject_id))
         OR (deleted_at IS NULL AND rater_id = app_account_id())
         OR app_is_moderator());

-- The third counter. No backfill: no listing review exists before this migration.
ALTER TABLE account_ratings
  ADD COLUMN good_count integer NOT NULL DEFAULT 0,
  ADD COLUMN good_sum   numeric(12,1) NOT NULL DEFAULT 0,
  ADD CONSTRAINT account_ratings_good_sum CHECK (good_sum BETWEEN good_count AND good_count * 5);
COMMENT ON TABLE account_ratings IS
  'S-B, S-G1: per account, the count and the sum of its live project reviews, property reviews and listing (goods) reviews, kept by delta in the transaction that changes a review. The average is sum / count where it is read. The accounts with a row are those that were ever rated.';

-- The one writer of the counters (0402), now with the third counter. Nobody holds EXECUTE on it; a trigger function calls it.
CREATE OR REPLACE FUNCTION account_rating_add(p_account uuid, p_kind text, p_count integer, p_sum numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_account IS NULL OR p_kind IS NULL OR p_count IS NULL OR p_sum IS NULL THEN
    RAISE EXCEPTION 'a rating delta names its account, its counter, a count and a sum' USING ERRCODE = '22023', CONSTRAINT = 'rating_delta';
  END IF;
  IF p_kind NOT IN ('project', 'property', 'good') THEN
    RAISE EXCEPTION 'a rating counter is project, property or good, not %', p_kind USING ERRCODE = '22023', CONSTRAINT = 'rating_kind';
  END IF;
  IF p_count = 0 AND p_sum = 0 THEN RETURN; END IF;
  IF p_count > 0 OR p_sum > 0 THEN
    INSERT INTO account_ratings (account_id) VALUES (p_account) ON CONFLICT (account_id) DO NOTHING;
  END IF;
  IF p_kind = 'project' THEN
    UPDATE account_ratings SET project_count = project_count + p_count, project_sum = project_sum + p_sum WHERE account_id = p_account;
  ELSIF p_kind = 'property' THEN
    UPDATE account_ratings SET property_count = property_count + p_count, property_sum = property_sum + p_sum WHERE account_id = p_account;
  ELSE
    UPDATE account_ratings SET good_count = good_count + p_count, good_sum = good_sum + p_sum WHERE account_id = p_account;
  END IF;
END $$;
COMMENT ON FUNCTION account_rating_add(uuid, text, integer, numeric) IS
  'S-B, S-G1: add a signed count and sum to one counter of account_ratings (project, property or good). The only writer; callable by no role, only from trg_rating_delta.';
REVOKE ALL ON FUNCTION account_rating_add(uuid, text, integer, numeric) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- 0402's two triggers, for the third table (the same function; the argument names the counter).
CREATE TRIGGER listing_reviews_rating_delta_row AFTER INSERT OR DELETE ON listing_reviews
  FOR EACH ROW EXECUTE FUNCTION trg_rating_delta('good');
CREATE TRIGGER listing_reviews_rating_delta_edit AFTER UPDATE ON listing_reviews
  FOR EACH ROW
  WHEN (OLD.rate IS DISTINCT FROM NEW.rate OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR OLD.subject_id IS DISTINCT FROM NEW.subject_id)
  EXECUTE FUNCTION trg_rating_delta('good');

-- THE PERSON NAMED RATES THE PUBLISHER, once per listing. The conflict test is the table's two unique indexes, taken as the insert's
-- own ON CONFLICT DO NOTHING, so two sends end in one rating and one `already_rated`.
CREATE FUNCTION listing_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  SELECT x.listing_id, x.owner_id INTO v_listing, v_owner FROM listing_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.listing_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- The rated publisher is told, without the stars or the name, and the tap opens their ratings page (0409).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.owner_id, 'newRating', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || left(d.listing_title, 40) || '».',
          'ratings', me, false);
  outcome := 'written';
END $$;
COMMENT ON FUNCTION listing_review_write(uuid, numeric, text) IS
  'S-G1 (0413): the person named in a confirmed goods deal rates its publisher, once per listing; the publisher is told (newRating, opens the ratings page).';
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;

-- THE PUBLISHER REPLIES, once. A rating is public, so "no such rating" and "not yours" are two answers (0402).
CREATE FUNCTION listing_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          left(v_name, 40) || ': ' || CASE WHEN length(v_text) > 60 THEN left(v_text, 60) || '...' ELSE v_text END,
          'myChats', me, false);
  outcome := 'replied';
END $$;
COMMENT ON FUNCTION listing_review_reply(uuid, text) IS
  'S-G1 (0413): the rated publisher replies once to a goods rating; the rater is told (newComment).';
REVOKE ALL ON FUNCTION listing_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_reply(uuid, text) TO mokawlon_app;

-- THE BUTTON'S QUESTION and the door's rule in one place that can see a taken-down rating: may the CALLER rate this deal now?
CREATE FUNCTION listing_review_can_write(p_deal uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM listing_deals d
     WHERE d.id = p_deal AND d.taker_id = app_account_id() AND d.state = 'confirmed'
       AND NOT EXISTS (SELECT 1 FROM listing_reviews r WHERE r.listing_id = d.listing_id))
$$;
COMMENT ON FUNCTION listing_review_can_write(uuid) IS
  'S-G1 (0413): may the caller rate this goods deal now: the person named, confirmed, and nothing rated for the listing. Sees a taken-down rating too: it is the door''s own rule.';
REVOKE ALL ON FUNCTION listing_review_can_write(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_can_write(uuid) TO mokawlon_app;
