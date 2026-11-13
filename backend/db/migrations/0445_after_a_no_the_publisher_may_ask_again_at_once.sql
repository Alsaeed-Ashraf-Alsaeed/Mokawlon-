-- منصة مقاولون — 0445 (the owner's deal ask, 13 Nov 2026, part a): after the person named answers «لا», the publisher may ask them
-- again at once. A «لا» may be a mistake.
--
-- WHY. The owner, first-hand (13 Nov 2026): «if they refused allow the first one to send another request the rejection maybe a
-- mistake so , one has a propty published the other contacted them the owner send a rewuenst the other reject mistankely then the
-- owner again send the owther accpets». Since 0396 (properties) and 0413 (goods), a «لا» barred the same publisher from naming the
-- same person for the same ad for 24 hours (`declined_recently`), so a «لا» pressed by mistake cost the deal a day.
--
-- WHAT IT DOES. Each propose door loses that one refusal and nothing else: the publisher may name the same person for the same ad
-- again as soon as they have answered «لا», and they are told, as before (`dealProposed`, in the same words), and can answer
-- again. What bounds asking again is what bounded every proposal already, and it stays: one open proposal per ad
-- (`already_proposed`), and the two meters, taken last: three proposals a day to one person, whatever they answered
-- (`deal_propose_pair`), and ten an hour and thirty a day for one publisher (`deal_propose`). So a «لا» by mistake costs one of the
-- pair's three, and a publisher who keeps asking a person who means «لا» is stopped at the third that day.
--
-- THE STRIP. backend/core's threadDeal stops hiding an ad this person declined within the day, in the same push: it offered
-- nothing the door would refuse, and the door no longer refuses it. The app needs nothing: under the «لا» it already draws the
-- question to ask again («اتفقت مع …؟») when the strip offers the ad. Its words for `declined_recently` stay, as does the API's
-- mapping of it, for a database before this one; no door here answers it.
--
-- LOCKS AND COST. None added, none moved: a refusal is taken away. A proposal after a «لا» is an ordinary proposal.
--
-- Each door is 0440's statement with ONE counted change (0301's method), which the test applies to that text: the block that
-- answered `declined_recently` gives way to a comment saying why it is gone. Both are restated as CREATE OR REPLACE, and the
-- grants as installed (the app calls both). The comments stay as installed: neither names the 24 hours.


-- property_deal_propose: 0440's statement without the 24 hours after a «لا»
CREATE OR REPLACE FUNCTION property_deal_propose(p_property uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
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
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذا العقار؟',
          'يفيد صاحب «' || left(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          'myChats', me, false);
  outcome := 'proposed';
END $$;
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- listing_deal_propose: 0440's statement without the 24 hours after a «لا»
CREATE OR REPLACE FUNCTION listing_deal_propose(p_listing uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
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
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذه السلعة؟',
          'يفيد صاحب «' || left(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          'myChats', me, false);
  outcome := 'proposed';
END $$;
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid) TO mokawlon_app;
