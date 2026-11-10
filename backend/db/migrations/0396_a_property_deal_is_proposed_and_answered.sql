-- منصة مقاولون — S-A (the property deal), step 2 of 2: who contacted an ad, the proposal, its three doors, and the void.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 10 Nov 2026: the publisher of a PROPERTY ad says «تم الاتفاق مع فلان»; only the person named, by «نعم، أخذت العقار»,
-- closes the ad and opens ONE rating of the publisher. The person named must have contacted the ad (no picking a friend).
-- Wanted ads have no deal (they close by G9, as today); goods listings and sponsored ads are out. The design is
-- contract-deal-rating-profile.md v2.2; 0395 added the four notification types this file speaks with.
--
-- WHAT IS HERE
--   advert_contacts  who contacted which ad THROUGH THE APP (J2 by advert writes it, via advert_contact_note). It is what
--                    makes "the person named contacted this ad" a fact the server holds and not a claim the owner makes.
--   property_deals   one row per proposal and how it ended: proposed, then confirmed | declined | withdrawn | voided.
--   three doors      property_deal_propose (the owner), property_deal_answer (the person named), property_deal_withdraw
--                    (the owner, while it is still open). Each takes the PROPERTY ROW's lock first, then the deal's: one lock
--                    order, so an answer, a withdrawal and the owner's own edit of the ad queue instead of racing.
--   the void         a proposal still open when its ad leaves the live set becomes 'voided' in the same transaction.
--
-- WHAT EACH REFUSAL IS. A door answers an `outcome` text and writes nothing on a refusal (a refusal is a value, not an
-- exception, so the answer reaches core and the transaction commits nothing). `unknown` is ONE answer for: the ad is not the
-- caller's or is not there, the thread is not the caller's or is not there, and the person named never contacted THIS ad (a
-- stranger is named nothing, and the owner learns nothing about who did not contact). The rest are about the caller's own
-- ad and own thread: wanted, not_live, taker_gone, blocked, already_proposed, declined_recently, rate_limited.
--
-- NOTICES. Person to person (by_system false, actor = who acted), so they are subject to a block; a block between the two is
-- refused at the door before any notice is written, so a blocked pair never reaches one.
--   propose  -> dealProposed to the person named, opens the chat LIST ('myChats'): notification_target has no chat, and a
--               target id is allowed only for the complaint place (notifications_check1);
--   confirm  -> dealConfirmed to the owner, opens the ad (target property): the owner's own page of a closed ad exists;
--   decline  -> dealDeclined to the owner, opens the ad;
--   withdraw -> the EXISTING `system` type to the person named (by_system false, actor = the owner), opens 'myChats'. Four
--               types were agreed as ONE set; a fifth would break it, and "the question is gone" needs no type of its own.
--   void     -> NOBODY. The cause already tells the owner (0377 a takedown, 0394 an ended run) and a dead question is
--               nothing the person named can act on: their dealProposed row stays (notifications are never deleted) and
--               the chat's strip simply disappears. If the owner later wants the person named told, it is one more
--               `system` row from the void trigger, not a type.
-- propertyRated has NO SENDER in this file: S-B (a later push) writes it. The value exists so the clients learn the set once.
-- Copy avoids gendered titles («الطرف الآخر», never "he"); the only user text is the ad's title, trimmed by app_trim.
--
-- PROPOSING: the owner of a LIVE, non-wanted ad names the other party of a thread of theirs who contacted THIS ad. ONE
-- proposal is open per ad (the unique index is the belt, the door's check the braces). After a DECLINE the same owner cannot
-- propose the same ad to the same person again for 24 hours (declined_recently); and two meters bound the rest: ten proposals an
-- hour and thirty a day per owner, and three a day per PAIR (owner, person named), so no cycle of propose and withdraw puts
-- more than three notices a day in one inbox. The meters are taken LAST, after every check that refuses, so a refused
-- proposal spends nothing. A confirmed deal is final: the ad is closed, and an owner who reopens it (G9) starts a new
-- proposal, not this one.
-- ANSWERING: only the person named. The ad must still be in `properties_live` AT THAT MOMENT, read from the view itself
-- and not restated: an ad that left the live set BY TIME (its run ended, its licence lapsed) changes no row, so no trigger
-- saw it, and the answer finds the proposal 'voided' (written, and answered `voided`). 'reserved' stays in the live set.

-- Up Migration

CREATE TYPE property_deal_state AS ENUM ('proposed', 'confirmed', 'declined', 'withdrawn', 'voided');
COMMENT ON TYPE property_deal_state IS
  'How a property deal stands (0396): proposed by the owner, then confirmed or declined by the person named, withdrawn by the owner, or voided when its ad left the live set.';

-- Who contacted which ad. No foreign key on advert_id: the kind CHECK widens to listings and sponsored ads later and each has its
-- own table, so the id names a row in a table the kind picks (as run_end_notices, 0394).
CREATE TABLE advert_contacts (
  kind      text NOT NULL CHECK (length(kind) <= 20) CHECK (kind IN ('property')),
  advert_id uuid NOT NULL,
  owner_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  other_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  first_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, advert_id, other_id),
  CHECK (owner_id <> other_id)
);
COMMENT ON TABLE advert_contacts IS
  'S-A (0396): an account that opened a thread with an ad''s owner FROM that ad through the app (J2 by advert), once per (ad, account). Written by advert_contact_note only; the owner reads the contacts of their own ads.';
-- THE QUERY THIS SERVES: the owner's candidates for a thread — the ads of MINE that THIS person contacted:
--   WHERE kind = 'property' AND owner_id = $me AND other_id = $other ORDER BY first_at DESC, advert_id DESC LIMIT 5
-- (read backwards: the index is ascending, so no DESC key is left without an `id` tiebreak) and the referencing side of the owner
-- foreign key.
CREATE INDEX advert_contacts_pair ON advert_contacts (owner_id, other_id, first_at, advert_id);
-- The referencing side of the other-party foreign key (DELETE FROM accounts scans it without this).
CREATE INDEX advert_contacts_other ON advert_contacts (other_id);
ALTER TABLE advert_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON advert_contacts FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON advert_contacts TO mokawlon_app;
-- The owner reads the contacts of their own ads. The contacting side reads nothing: they know whom they wrote to.
CREATE POLICY advert_contacts_owner ON advert_contacts FOR SELECT USING (owner_id = app_account_id());

CREATE TABLE property_deals (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  property_id    uuid NOT NULL REFERENCES properties ON DELETE CASCADE,
  owner_id       uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  taker_id       uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- The ad's title when it was proposed: the strip and the notices name the ad, and a CLOSED ad is no longer in the live view.
  property_title text NOT NULL CHECK (length(property_title) BETWEEN 1 AND 80),
  state          property_deal_state NOT NULL DEFAULT 'proposed',
  proposed_at    timestamptz NOT NULL DEFAULT now(),
  -- When it stopped being open, whichever way: answered, withdrawn or voided. Null exactly while it is proposed.
  answered_at    timestamptz,
  CHECK (owner_id <> taker_id),
  CHECK ((state = 'proposed') = (answered_at IS NULL))
);
COMMENT ON TABLE property_deals IS
  'S-A (0396): a property ad''s owner proposed «تم الاتفاق مع فلان» and the person named answered. Written by property_deal_propose, _answer and _withdraw and by the void trigger; the two parties read it.';
-- THE QUERIES THESE SERVE:
--  (1) one open proposal per ad, and the door''s "is one open" test and the void trigger's UPDATE:
--        WHERE property_id = $1 AND state = 'proposed'                            -> property_deals_one_open
--  (2) one confirmed deal per ad (a closed ad is confirmed once)                  -> property_deals_one_confirmed
--  (3) the cooldown: WHERE property_id = $1 AND taker_id = $2 AND state = 'declined' AND answered_at > now() - 24h,
--      and the referencing side of the property foreign key                       -> property_deals_property_taker
--  (4) the strip: the deals of one PAIR, either way round, newest first:
--        WHERE owner_id = $a AND taker_id = $b ORDER BY proposed_at DESC, id DESC LIMIT 2   -> property_deals_pair
--      (and the referencing side of the owner foreign key)
--  (5) the referencing side of the taker foreign key (DELETE FROM accounts)       -> property_deals_taker
CREATE UNIQUE INDEX property_deals_one_open ON property_deals (property_id) WHERE state = 'proposed';
CREATE UNIQUE INDEX property_deals_one_confirmed ON property_deals (property_id) WHERE state = 'confirmed';
CREATE INDEX property_deals_property_taker ON property_deals (property_id, taker_id, answered_at);
CREATE INDEX property_deals_pair ON property_deals (owner_id, taker_id, proposed_at DESC, id DESC);
CREATE INDEX property_deals_taker ON property_deals (taker_id);
ALTER TABLE property_deals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON property_deals FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON property_deals TO mokawlon_app;
CREATE POLICY property_deals_party ON property_deals FOR SELECT
  USING (owner_id = app_account_id() OR taker_id = app_account_id());

-- J2 by advert records the contact. Called by core right after a property thread is opened; the caller is the contacting side.
-- A wanted ad has no deal, so it records nothing; neither does the owner's own ad or an ad that is not live.
CREATE FUNCTION advert_contact_note(p_kind text, p_advert uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF p_kind IS DISTINCT FROM 'property' THEN RETURN false; END IF;
  SELECT l.owner_id INTO owner FROM properties_live l WHERE l.id = p_advert AND l.offer_group <> 'wanted';
  IF NOT FOUND OR owner = me THEN RETURN false; END IF;
  INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', p_advert, owner, me)
  ON CONFLICT (kind, advert_id, other_id) DO NOTHING;
  RETURN true;
END $$;
COMMENT ON FUNCTION advert_contact_note(text, uuid) IS
  'S-A (0396): the caller contacted this live, non-wanted property that is not theirs: recorded once. Called by openThreadByAdvert after the thread is open.';
REVOKE ALL ON FUNCTION advert_contact_note(text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION advert_contact_note(text, uuid) TO mokawlon_app;

-- THE OWNER PROPOSES. `p_thread` names the person: the other party of the owner's own thread.
CREATE FUNCTION property_deal_propose(p_property uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); p properties%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text;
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
  IF NOT account_is_live(taker) THEN outcome := 'taker_gone'; RETURN; END IF;
  IF blocked_between(me, taker) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM property_deals d WHERE d.property_id = p_property AND d.state = 'proposed') THEN
    outcome := 'already_proposed'; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM property_deals d
              WHERE d.property_id = p_property AND d.taker_id = taker AND d.state = 'declined'
                AND d.answered_at > now() - interval '24 hours') THEN
    outcome := 'declined_recently'; RETURN;
  END IF;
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
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذا العقار؟',
          'يفيد صاحب «' || left(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          'myChats', me, false);
  outcome := 'proposed';
END $$;
COMMENT ON FUNCTION property_deal_propose(uuid, uuid) IS
  'S-A (0396): the owner of a live, non-wanted property proposes a deal to the other party of their thread, who must have contacted THIS ad. Refusals are outcomes and write nothing.';
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- THE PERSON NAMED ANSWERS. Accept closes the ad and tells the owner; decline tells the owner and leaves the ad.
CREATE FUNCTION property_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id INTO v_property FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The ad's row, then the deal's: the lock order every door here keeps.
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
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the close below, finds nothing open to void.
    UPDATE property_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE properties SET deal_status = 'closed' WHERE id = d.property_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ عقارك',
            'أُغلق إعلان «' || left(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            'property', d.property_id, me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE property_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ العقار',
            'رفض الطرف الآخر تأكيد أخذ «' || left(d.property_title, 40) || '». لم يُغلق الإعلان.',
            'property', d.property_id, me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $$;
COMMENT ON FUNCTION property_deal_answer(uuid, boolean) IS
  'S-A (0396): the person named answers. Accept closes the ad (deal_status closed) and tells the owner; decline tells the owner; an ad no longer live is voided and refused.';
REVOKE ALL ON FUNCTION property_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_answer(uuid, boolean) TO mokawlon_app;

-- THE OWNER WITHDRAWS, while it is still open. The person named is told with the existing `system` type.
CREATE FUNCTION property_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid;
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
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.taker_id, 'system', 'سحب صاحب الإعلان طلب التأكيد',
          'لم يعد مطلوبًا منك تأكيد أخذ «' || left(d.property_title, 40) || '».',
          'myChats', me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $$;
COMMENT ON FUNCTION property_deal_withdraw(uuid) IS
  'S-A (0396): the owner takes back an open proposal; the person named is told with a system notice. Only the owner, only while it is proposed.';
REVOKE ALL ON FUNCTION property_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_withdraw(uuid) TO mokawlon_app;

-- THE VOID. A proposal still 'proposed' when its ad leaves the live set BY A ROW CHANGE is voided in the same transaction:
-- closed by G9 or the owner, paused, sent back for review by an edit, rejected, deleted, its owner suspended or deleted
-- (owner_visible). The WHEN is the view's own column conditions (0207) read on OLD and on NEW: it fires on the transition out,
-- not on every update of an ad that is already out. Leaving BY TIME changes no row and is the answer door's (above).
-- NO `UPDATE OF <columns>` LIST, ON PURPOSE: Postgres reads that list against the columns the UPDATE statement NAMES, not the
-- ones a BEFORE trigger changed. An owner's edit of an ad's text names only `title`, and trg_properties_publish then sends the
-- ad back to review (status 'pending') in a BEFORE trigger: with the list, this trigger never saw it and the proposal stayed
-- open on an ad no longer on the board (the first version of this file, caught by its own test). The WHEN is the whole guard.
CREATE FUNCTION trg_properties_void_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE property_deals SET state = 'voided', answered_at = now() WHERE property_id = NEW.id AND state = 'proposed';
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_properties_void_deals() IS
  'S-A (0396): an ad that left the live set voids its open proposal in the same transaction. Fired by properties_void_deals; tells nobody.';
REVOKE ALL ON FUNCTION trg_properties_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER properties_void_deals
  AFTER UPDATE ON properties
  FOR EACH ROW
  WHEN ((OLD.status = 'approved' AND OLD.is_active AND OLD.owner_visible AND OLD.deleted_at IS NULL
         AND OLD.deal_status IN ('available', 'reserved'))
        AND NOT (NEW.status = 'approved' AND NEW.is_active AND NEW.owner_visible AND NEW.deleted_at IS NULL
                 AND NEW.deal_status IN ('available', 'reserved')))
  EXECUTE FUNCTION trg_properties_void_deals();
