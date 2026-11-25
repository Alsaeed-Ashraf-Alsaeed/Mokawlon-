-- منصة مقاولون — 0520: a deal that stops being proposed reads its question as answered, and tells the chat it is shown in.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 25 Nov 2026, first-hand, on the walk's findings «4-ffix it» (F45) and «6-fix it» (F59), then «send them all to the goods
-- agent». Both are on the deal path, for both families (a property ad's and a goods listing's), and both are one fact seen from two
-- places: THE DEAL MOVED, AND NOBODY WHO SHOWS IT WAS TOLD BY THE DATABASE.
--
-- F59, THE QUESTION THAT STAYS UNREAD. «هل أخذت هذا العقار؟» / «هل أخذت هذه السلعة؟» (`dealProposed`) is written in the person named's
-- inbox with the proposal. They answer it in the chat (or the dialog), not by tapping the notice, so it stayed unread with «أكّد ذلك
-- أو ارفضه» under it, one more for every «تم الاتفاق»; the bell counted them. A tap on the notice marks it, and nothing else did. The same
-- holds when the publisher withdraws, when the ad leaves the board (0396's void, 0434's notice), and when an account leaves (0435).
--
-- F45, THE OPEN CHAT THAT DOES NOT MOVE. The strip in a chat room (the question, the wait, «لم يؤكد أخذ …», the rating prompt) is read when
-- the room opens and when the room hears a PUSH (ShownPageNudge). F45 WAS NOT REPRODUCED FROM ORIGIN: the walk's likely cause was F33's
-- keyboard (the confirm dialog hands the focus back to the composer, whose keyboard rises and hides the strip: pathwalk item 24, which
-- origin's 5bddc623f already stops; the app half of this batch also draws an answer in one quiet line while the keyboard is up). What
-- this batch closes are the gaps a push has, the ones the finding names: the worker sends at most three to a person in a round and sixty a
-- day per sender (worker.ts), a notice a person muted or a phone with no permission or no token gets none, and a page that was in the
-- middle of a read when it came drops it. It adds the room's own channel, its live stream (J7, `GET /chats/:id/stream`), which carries
-- the messages as they are sent: a deal moving sent nothing down it. WHAT THAT MAKES CERTAIN, AND NO MORE: a room that holds its stream is
-- told when the deal moves, and a room whose stream dropped and came back reads its strip again as it returns (the app keeps a mark for
-- an event it may have missed; a `deal` frame has no id, so the stream cannot replay it). It does not reach a move that lands between the
-- room's first read of the strip and its stream's subscription: only a push does.
--
-- WHAT THIS ADDS, in one place that every writer of a deal passes through, the row's state:
--   (1) `proposal_notice_id` on both deal tables: the id of the `dealProposed` notice the proposal wrote, named before either row is
--       written (the two propose doors, restated), so the deal knows WHICH notice asks its question. No foreign key: a notice a person
--       deleted from their inbox leaves nothing to keep consistent, and a column nothing references needs no index.
--   (2) an AFTER trigger on each deal table, on INSERT and on a change of `state`:
--         - when a deal LEAVES 'proposed', by whatever writer (confirm, decline, withdraw, the void trigger's and 0435's UPDATEs, the
--           answer door's own void for an advert gone by time), the notice it holds is read, in the same transaction, and no other;
--         - and the chat the deal is shown in (deal_conversation, 0450's rule) is told on the realtime channel, at COMMIT:
--           {"t":"deal","conv":<chat id>}. The hub turns it into `event: deal` on the stream of that conversation (api/realtime.ts,
--           stream-routes.ts), and the open room reads its strip again.
--   (3) an AFTER trigger on each rating table (a rating written, its stars or its words changed, a reply written, a rating taken down,
--       a rating row deleted): the strip also draws the rating and the reply, so the same chat is told.
--   (4) a backfill of the deals that exist: each deal is linked to the notice its proposal wrote (the one `dealProposed` notice of that
--       person from that person, written in the proposal's own transaction, so at the proposal's own moment), and the notice of each deal
--       that is no longer proposed is read. A deal with no single such notice is left unlinked, and its notice as it was.
--
-- WHAT STAYS. «The person who acted» is not told by a notice (their own call reads the strip again): the wake goes to every stream of the
-- chat, theirs too, which costs their room one read. A notice's push is unchanged (a read notice sends none, push_job: so a proposal
-- answered in the seconds before the worker reached it sends nothing, and its answer or withdrawal still does). Nobody is
-- woken in ETL mode (the wake is news, and no loader writes a deal); a notice is still read there, because a state is not news. A proposal that ends only BY TIME (its advert's run ran out, its
-- licence lapsed: no row changes, so no trigger sees it; the strip and the answer door read it 'voided') keeps its notice unread until
-- the person taps it in the inbox or taps its push: no writer of the deal runs at that moment. Opening the chat from the list does not
-- read it (only the inbox row and a push tap mark a notice), and a voided deal offers no answer to give. Closing that gap needs the sweeps
-- that end a run to touch the deals: another batch.
--
-- LOCKS. The mark is one row of `notifications` by its id, inside the transaction that already holds the account, the advert and the deal
-- in the order of every deal door (accounts, then the advert, then the deal). It is taken `FOR UPDATE SKIP LOCKED`, and the UPDATE
-- follows by the id that came back. WHY NOT A PLAIN UPDATE: `notifications_mark_all_read` locks a person's unread rows in the order its
-- scan finds them, and `account_delete` of a publisher with two ads proposed to one person marks that person's notices in the order of
-- the ads. A person marking all read holds the second notice and waits for the first; the deletion holds the first and waits for the
-- second: a deadlock, which fails one of the two calls with a 500. A notice another transaction holds is skipped instead of waited for.
-- Every holder of a notice's row marks that notice read (the person's `notification_mark_read` or `notifications_mark_all_read`) or
-- deletes it, so the skip loses nothing unless the holder rolls back, and then the notice stays unread, as one never told would. The
-- wake takes no lock at all.
--
-- COST. A deal row's state changes about three times in its life: per change one probe of conversations_pair_advert (deal_conversation,
-- 0450: measured there at 4 buffers), one pg_notify (a payload of two uuids, delivered at COMMIT), and, when it leaves 'proposed', one
-- UPDATE of a notice by its primary key. A rating: one probe and one pg_notify.
--
-- EVERYTHING ELSE AS INSTALLED. The two propose doors are 0454's statements with counted changes (0301's method): a variable, the notice's
-- id named before the deal's INSERT, the column in that INSERT, and the id in the notice's INSERT. Locks, checks, words, meters, order,
-- ETL mode, SECURITY DEFINER, owner, search_path and volatility are untouched. The bootstrap's event trigger strips EXECUTE on every
-- CREATE OR REPLACE of a definer, so each grant is restated as installed (the app's, nobody else's).

-- Up Migration

-- ---------------------------------------------------------------------------------------------------------------------------------
-- (1) The deal holds the notice that asks its question
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE property_deals ADD COLUMN proposal_notice_id uuid;
ALTER TABLE listing_deals ADD COLUMN proposal_notice_id uuid;
COMMENT ON COLUMN property_deals.proposal_notice_id IS
  '0520: the id of the dealProposed notice this proposal wrote in the taker''s inbox, named by property_deal_propose before either row is written. When the deal leaves proposed, trg_property_deals_move reads that one notice. NULL for a deal from before 0520 that the backfill could not tie to a single notice. No foreign key: nothing is kept consistent with a notice the taker deleted.';
COMMENT ON COLUMN listing_deals.proposal_notice_id IS
  '0520: the id of the dealProposed notice this proposal wrote in the taker''s inbox, named by listing_deal_propose before either row is written. When the deal leaves proposed, trg_listing_deals_move reads that one notice. NULL for a deal from before 0520 that the backfill could not tie to a single notice. No foreign key: nothing is kept consistent with a notice the taker deleted.';

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The two propose doors, each as installed (0454) but for the notice's id
-- ---------------------------------------------------------------------------------------------------------------------------------

-- property_deal_propose: 0454's statement; the notice's id named before the deal's INSERT and held by the deal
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
  -- 0520: the proposal's own notice is NAMED before either row is written, and the deal holds it: when the deal stops being
  -- proposed, however it stops, the trigger on the deal reads that one notice (and no other) as read.
  v_notice := uuidv7();
  INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, proposal_notice_id)
  VALUES (p_property, me, taker, v_title, v_notice) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'property', p_property);
  INSERT INTO notifications (id, account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (v_notice, taker, 'dealProposed', 'هل أخذت هذا العقار؟',
          'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- listing_deal_propose: 0454's statement; the notice's id named before the deal's INSERT and held by the deal
CREATE OR REPLACE FUNCTION public.listing_deal_propose(p_listing uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); l listings%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid; v_notice uuid;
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
  -- 0520: the proposal's own notice is NAMED before either row is written, and the deal holds it: when the deal stops being
  -- proposed, however it stops, the trigger on the deal reads that one notice (and no other) as read.
  v_notice := uuidv7();
  INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, proposal_notice_id)
  VALUES (p_listing, me, taker, v_title, v_notice) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'listing', p_listing);
  INSERT INTO notifications (id, account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (v_notice, taker, 'dealProposed', 'هل أخذت هذه السلعة؟',
          'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- (2) What a deal moving does: tell its chat, and read the question it asked
-- ---------------------------------------------------------------------------------------------------------------------------------

-- The wake: the chat a deal is shown in hears that the deal moved, at COMMIT. The payload is two words and a uuid, as the hub reads
-- every payload (api/realtime.ts `topicOf`: ids only, under 8 KB by construction). A pair with no chat has none to tell. Not a definer,
-- as deal_conversation (0450), which it calls: reached only from the four trigger functions below, definers the owner owns; no other
-- role may execute it. Nothing is told in ETL mode: the wake is news, and a loader's rows are history.
CREATE FUNCTION deal_chat_wake(p_owner uuid, p_taker uuid, p_kind text, p_advert uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_chat uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  v_chat := deal_conversation(p_owner, p_taker, p_kind, p_advert);
  IF v_chat IS NOT NULL THEN
    PERFORM pg_notify('realtime', json_build_object('t', 'deal', 'conv', v_chat)::text);
  END IF;
END $$;
COMMENT ON FUNCTION deal_chat_wake(uuid, uuid, text, uuid) IS
  '0520: tells the chat a deal is shown in (deal_conversation) that the deal moved, on the realtime channel at COMMIT: {"t":"deal","conv":<chat>}, which the API turns into `event: deal` on that conversation''s stream. Nothing in ETL mode; nothing for a pair with no chat. Called by the four deal and rating triggers only.';
REVOKE ALL ON FUNCTION deal_chat_wake(uuid, uuid, text, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- A property deal: its chat is told when it is proposed and each time its state changes; the notice it holds is read when it stops
-- being proposed. `account_id = OLD.taker_id` binds the mark to the person named (a deal written by hand with another's id marks nothing
-- of theirs). The row is taken SKIP LOCKED (LOCKS above). In ETL mode the notice is still read (a void the loader's UPDATE of an advert
-- causes is a state, not news) and nobody is told.
CREATE FUNCTION trg_property_deals_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.state = 'proposed' AND NEW.state <> 'proposed' AND OLD.proposal_notice_id IS NOT NULL THEN
    UPDATE notifications SET read = true
     WHERE id = (SELECT n.id FROM notifications n
                  WHERE n.id = OLD.proposal_notice_id AND n.account_id = OLD.taker_id AND NOT n.read
                  FOR UPDATE SKIP LOCKED);
  END IF;
  PERFORM deal_chat_wake(NEW.owner_id, NEW.taker_id, 'property', NEW.property_id);
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_property_deals_move() IS
  '0520: after a property deal is written or changes state: the notice its proposal wrote is read when it stops being proposed (confirmed, declined, withdrawn, voided, by any writer), and its chat is told (deal_chat_wake).';
REVOKE ALL ON FUNCTION trg_property_deals_move() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER property_deals_move AFTER INSERT OR UPDATE OF state ON property_deals
  FOR EACH ROW EXECUTE FUNCTION trg_property_deals_move();

CREATE FUNCTION trg_listing_deals_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.state = 'proposed' AND NEW.state <> 'proposed' AND OLD.proposal_notice_id IS NOT NULL THEN
    UPDATE notifications SET read = true
     WHERE id = (SELECT n.id FROM notifications n
                  WHERE n.id = OLD.proposal_notice_id AND n.account_id = OLD.taker_id AND NOT n.read
                  FOR UPDATE SKIP LOCKED);
  END IF;
  PERFORM deal_chat_wake(NEW.owner_id, NEW.taker_id, 'listing', NEW.listing_id);
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_listing_deals_move() IS
  '0520: after a goods deal is written or changes state: the notice its proposal wrote is read when it stops being proposed (confirmed, declined, withdrawn, voided, by any writer), and its chat is told (deal_chat_wake).';
REVOKE ALL ON FUNCTION trg_listing_deals_move() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER listing_deals_move AFTER INSERT OR UPDATE OF state ON listing_deals
  FOR EACH ROW EXECUTE FUNCTION trg_listing_deals_move();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- (3) A rating moves the strip too: the stars and the words, the reply, a takedown
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION trg_property_reviews_wake() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM deal_chat_wake(OLD.subject_id, OLD.rater_id, 'property', OLD.property_id);
    RETURN NULL;
  END IF;
  PERFORM deal_chat_wake(NEW.subject_id, NEW.rater_id, 'property', NEW.property_id);
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_property_reviews_wake() IS
  '0520: after a property deal is rated, the rating''s stars or words change, it is replied to, taken down or deleted: the chat the deal is shown in is told (deal_chat_wake), because its strip draws the rating and the reply.';
REVOKE ALL ON FUNCTION trg_property_reviews_wake() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER property_reviews_wake AFTER INSERT OR UPDATE OF reply, replied_at, deleted_at, rate, body OR DELETE ON property_reviews
  FOR EACH ROW EXECUTE FUNCTION trg_property_reviews_wake();

CREATE FUNCTION trg_listing_reviews_wake() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM deal_chat_wake(OLD.subject_id, OLD.rater_id, 'listing', OLD.listing_id);
    RETURN NULL;
  END IF;
  PERFORM deal_chat_wake(NEW.subject_id, NEW.rater_id, 'listing', NEW.listing_id);
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_listing_reviews_wake() IS
  '0520: after a goods deal is rated, the rating''s stars or words change, it is replied to, taken down or deleted: the chat the deal is shown in is told (deal_chat_wake), because its strip draws the rating and the reply.';
REVOKE ALL ON FUNCTION trg_listing_reviews_wake() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER listing_reviews_wake AFTER INSERT OR UPDATE OF reply, replied_at, deleted_at, rate, body OR DELETE ON listing_reviews
  FOR EACH ROW EXECUTE FUNCTION trg_listing_reviews_wake();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- (4) The deals that exist
-- ---------------------------------------------------------------------------------------------------------------------------------
-- BACKFILL: link each deal to the one notice its proposal wrote. The proposal wrote the deal and the notice in ONE transaction, so the
-- deal's `proposed_at` and the notice's `created_at` are one moment; the notice is the person named's, by the publisher, of the type and
-- the title the door writes. A deal with not exactly one such notice stays unlinked.
-- marker: backfill property
WITH one AS (
  SELECT d.id AS deal_id, (array_agg(n.id))[1] AS notice_id
    FROM property_deals d
    JOIN notifications n ON n.account_id = d.taker_id AND n.actor_id = d.owner_id AND n.type = 'dealProposed'
                        AND n.created_at = d.proposed_at AND n.title = 'هل أخذت هذا العقار؟'
   WHERE d.proposal_notice_id IS NULL
   GROUP BY d.id HAVING count(*) = 1)
UPDATE property_deals d SET proposal_notice_id = one.notice_id FROM one WHERE d.id = one.deal_id;
-- marker: backfill listing
WITH one AS (
  SELECT d.id AS deal_id, (array_agg(n.id))[1] AS notice_id
    FROM listing_deals d
    JOIN notifications n ON n.account_id = d.taker_id AND n.actor_id = d.owner_id AND n.type = 'dealProposed'
                        AND n.created_at = d.proposed_at AND n.title = 'هل أخذت هذه السلعة؟'
   WHERE d.proposal_notice_id IS NULL
   GROUP BY d.id HAVING count(*) = 1)
UPDATE listing_deals d SET proposal_notice_id = one.notice_id FROM one WHERE d.id = one.deal_id;
-- marker: read property
UPDATE notifications n SET read = true
  FROM property_deals d WHERE d.proposal_notice_id = n.id AND n.account_id = d.taker_id AND d.state <> 'proposed' AND NOT n.read;
-- marker: read listing
UPDATE notifications n SET read = true
  FROM listing_deals d WHERE d.proposal_notice_id = n.id AND n.account_id = d.taker_id AND d.state <> 'proposed' AND NOT n.read;
