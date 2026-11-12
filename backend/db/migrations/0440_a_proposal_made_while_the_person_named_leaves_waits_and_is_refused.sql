-- منصة مقاولون — 0440 (NOTIFY-ALL item 12, after G2): a deal proposal made while the person it names is leaving waits for the
-- leaving, and is refused once they have left.
--
-- WHY. 0435 made a deletion void every open proposal that names the leaver, and tell its publisher. Its header wrote down a window
-- it did not close: a proposal made while the deletion is still open reads the person named as live (the deletion is not committed),
-- is written, and commits without waiting, because the propose doors' locks on that account are KEY SHARE (the foreign keys' checks,
-- and the goods door's own first lock, 0413), which never waits for the FOR NO KEY UPDATE that every account path has taken since
-- 0412. When the deletion commits, the proposal names an account that has gone and stays `proposed`: the ad takes no other proposal
-- until its publisher withdraws it, and nothing tells them to. The same lock pair left the mirror order open too (below), which 0435
-- did not write down. Both are loops left open, against the owner's rules (12 Nov 2026, first-hand: «cover all the cases and close
-- all the loops»; every action pushes a notification and updates its page, AGENTS.md).
--
-- WHAT IT DOES. Each propose door takes the person named's account row FOR SHARE before it asks whether that person is live
-- (`account_is_live`): property_deal_propose (0396), which took no lock on that row, gains the lock right before the question;
-- listing_deal_propose (0413) already took that row first («ACCOUNTS FIRST»), FOR KEY SHARE, and now takes it FOR SHARE. A deletion
-- or a suspension of that account that is still open holds the row FOR NO KEY UPDATE, which SHARE waits for. When it commits, the
-- next statement's snapshot sees what it decided, and the door answers «taker_gone», which the routes already answer (409) and the
-- app already words («تعذّر إتمام الاتفاق، فحساب الطرف الآخر لم يعد متاحًا»). Nothing is written and nobody is told: no proposal
-- was made. If it rolls back, the door goes on as before.
--   The mirror order is closed by the same lock. Before it, a proposal still open when the deletion ran was not waited for either (the
-- deletion's UPDATE of the account takes FOR NO KEY UPDATE, which KEY SHARE does not hold back), so the deletion's statement (0435)
-- could not see it, and it outlived the deletion the same way. Now the proposal holds the row FOR SHARE until it commits, the
-- deletion waits for it there, then reads that proposal, voids it and tells the publisher. The test proves both orders on both
-- boards; without the lock, neither order waits (its mutation round).
--   A suspension in the same moment is now waited for and refused, as a person already suspended is refused. What a suspension does
-- to the proposals made BEFORE it is row 3 of item 12, owed by the suspension batch, and not changed here.
--
-- WHERE, AND WHY THERE. Each door keeps its own lock order. The property door locks the ad first (0396: every door on a property
-- deal queues there), so its new lock comes after every refusal that needs nobody's row: signed in, the caller's ad, the caller's
-- thread, a person who contacted THIS ad, not a wanted ad, an ad on the board. A stranger is refused before holding anybody's row.
-- The goods door's lock stays where 0413 put it, first, before the listing's row: no new lock, no change of order, and no lock taken
-- twice (a second, stronger lock further down would upgrade a lock while the door holds the listing). It waits there holding nothing
-- else. Only a party of the thread reaches it (the thread is read first), as 0413's KEY SHARE was reached, and a call that is then
-- refused ends at once.
--
-- LOCKS. No new lock in the goods door, one in the property door: the person named's account row, FOR SHARE, until the proposal
-- commits. It waits only for a path that changes that account's row (an UPDATE of `accounts`, which takes FOR NO KEY UPDATE: a
-- deletion, a suspension, an edit of the account), and such a path waits for it in turn, for the length of one proposal. It never
-- waits for, and never delays, a foreign-key check or a notice to that person (KEY SHARE), which is what 0412's choice was for, nor
-- another proposal naming the same person (SHARE beside SHARE). A path on an account changes that account's own rows (its ads,
-- through the triggers on `accounts`), never another publisher's ad, so the account path a door waits for never waits for that
-- door: a cycle needs two people who each propose to the other while each deletes their own account at the same moment, and Postgres
-- breaks it with a deadlock error, not a hang.
--
-- COST. One primary-key row lock per proposal. Proposals are rare and metered (`deal_propose`, `deal_propose_pair`).
--
-- THE APP. Nothing to change: «taker_gone» is an existing outcome.
--
-- Each door is its last migration's statement with ONE counted change (0301's method), which the test applies to that text: the
-- property door gains one statement, the goods door's first lock changes its mode. Both are restated as CREATE OR REPLACE; the
-- grants are restated as installed (the app calls both), and the comments name the new duty.


-- property_deal_propose: 0396's statement with the lock before the liveness check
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
  'S-A (0396): the owner of a live, non-wanted property proposes a deal to the other party of their thread, who must have contacted THIS ad. Refusals are outcomes and write nothing. 0440: the person named''s account row is taken FOR SHARE before they are read as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.';
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- listing_deal_propose: 0413's statement with its first lock on the person named, FOR SHARE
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
  'S-G1 (0413): the publisher of a live, non-wanted listing proposes a deal to the other party of their thread, who must have contacted THIS listing. Refusals are outcomes and write nothing. 0440: the person named''s account row is taken FOR SHARE before they are read as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.';
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid) TO mokawlon_app;
