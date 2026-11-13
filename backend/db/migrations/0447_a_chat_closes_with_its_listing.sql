-- منصة مقاولون — closed chats, step 2 of 2: a chat closes with its listing.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 13 Nov 2026, first-hand: «top two tabs closed and opened … closed means the lisiting is closed by both parties
-- agreement. open means still active … each chat is a listing» (~17:20); «1-no more messgaes when a lsiting is closed , 2-when the
-- project is done and closed» (~17:35); «the two people whoe agreed can still contonue the chat even when closed» (~17:38); «if the
-- owner cloaed or canceld the project for any reason close the chats» (~17:42); and, approving the plan (~18:10), «2-no» (a pause
-- does not close a chat) and «4-not for now» (a sponsored ad's chats never close). The plan is m2m3/chats-plan/PLAN.md, batch B1.
--
-- WHAT A CLOSED CHAT IS. `conversations.closed_at` + `closed_as`: 'agreed' for the pair who agreed on the advert (closed, and still
-- writable), 'readOnly' for everyone else who contacted it, NULL while it is open. A stored cache of ONE rule, `advert_closure`, so
-- the tabs, their counts and (B2) the send refusal each read one column of a row they read already.
--
-- THE RULE (advert_closure), read from the advert's own table, never its live view: a chat about an ad that has since closed is
-- still that ad's (0436, 0439).
--   property  closed when deal_status is 'closed', or its owner withdrew it (deleted_at with no standing takedown). The pair who
--             agreed: the confirmed deal never reopened (0424's reopened_at IS NULL).
--   listing   the same, with 'sold', and the twin of 0424 below (listing_deals.reopened_at).
--   request   closed when 'completed' or 'closed', or its customer withdrew it. The pair: the customer and the hire in D2's sense
--             (`cancelled_at` NULL, or the project's own cancel stamp: chat.ts openThreadAsHired). Not at the hire (~17:35).
--   anything else (a sponsored ad, a general chat) never closes: a people chat (~18:38), and a CHECK says so on the row.
-- «A standing takedown» is my_content_taken_down's test without its caller filter (0384): a report that took it down at the very
-- `deleted_at` it carries. A moderator's takedown, and its restore, close nothing. Neither does a pause, an edit sent back to review,
-- an expiry or a suspension: none of them moves what the rule reads.
-- `since` is when it closed: the deal's answered_at, the project's completed_at or cancelled_at, the withdrawal's deleted_at, or,
-- closed by hand, the advert's updated_at (touch_updated_at stamps the closing transaction's now(), so a live close and the backfill
-- below write the same moment).
--
-- THE SYNC (advert_chats_sync) marks every chat about one advert from the rule, in ONE statement in 0434's shape (a data-modifying
-- WITH: the UPDATE runs to its end whatever the INSERT reads), and tells, by the system (type `system`, by_system, no actor):
--   into readOnly (from open, or from agreed)  «تم إغلاق الإعلان» / «تم إغلاق المشروع»; a tap opens «مغلقة» (myClosedChats, 0446)
--   back to open                              «أُعيد فتح الإعلان» / «أُعيد فتح المشروع»; a tap opens the chats page (myChats)
-- the party who is not the advert's owner. NOT told: the actor (app_account_id(), still set at COMMIT: set_config(…, true) lasts
-- to the end of the transaction, and deferred triggers fire before it ends); the owner (they acted, or their door told them); the
-- pair who agreed, into 'agreed' (their own agreement told them); a deleted account; anything in ETL mode; a pair one of whom has
-- blocked the other (the chat is hidden from both, chat.ts); anyone already told something in this transaction (`created_at =
-- now()`: one notice per person per action, so set_open's, the void's, the withdrawal's and the deletion's own notices stand
-- alone); and everyone, when the advert's owner has left (an account that leaves tells nobody it chatted with, 0442).
--
-- WHY AT COMMIT (deferred constraint triggers), against 0270's stance on deferred checks. Three doors move the advert's row BEFORE
-- the data the rule reads: report_resolve hides the content before it stamps the report's took_down_at (0387), so an immediate sync
-- would read a moderator's takedown as the owner's withdrawal and close every chat; account_delete closes the leaver's projects
-- before it marks the account (0441), so the leaver rule could not be read; and set_open, the void and the withdrawal write their own
-- notices after the row moves, so the dedupe would have to copy each door's recipients. At COMMIT all three read the final state.
-- The guards: the sync never raises (it only marks chats and inserts notices, every value inside its CHECKs); the set of deferred
-- constraint triggers is pinned by name in schema-audit, so a third one is a decision; and within the closing transaction the mark is
-- not visible, which nothing reads there (born-closed below reads the advert, not the mark).
--
-- BORN CLOSED. A chat opened about an advert already closed is marked at its insert from the same rule, after the advert's row is
-- taken FOR SHARE: every closing door holds that row FOR UPDATE or NO KEY UPDATE (the deal doors, G9, request_complete, the plan's
-- recount, set_open, cancel, withdraw, the deletion), which SHARE waits for, so an insert in that moment reads what the closer
-- committed; and an insert holding SHARE makes the closer wait, so its sync, after the insert commits, sees the new chat. KEY SHARE
-- would not wait for G9's plain UPDATE (0412, 0440).
--
-- THE LISTING TWIN OF 0424. listing_deals.reopened_at: without it, a good sold, put back on sale and sold again by hand would name its
-- first taker as the pair who agreed.
--
-- BACKFILL. listing_deals.reopened_at by 0424's method, then the sync itself over every advert a chat is about, telling nobody (a
-- backfill is history), so a backfilled row is a door's row by construction.
--
-- COST. A close, a reopen or a withdrawal reads the advert, its deal or hire and one report probe, then the advert's chats through
-- `conversations_about`, and writes one notice per contact told. Every other move of status or deleted_at (a review, a hire, a
-- takedown) pays the same reads and changes nothing. A chat's insert pays the rule's few primary-key reads.
--
-- NOT HERE. The send refusal of a read-only chat (B2, 0448); the tabs, the cards and the counts on the wire (B3); the app and the site.

-- Up Migration

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The mark
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE conversations
  ADD COLUMN closed_at timestamptz,
  ADD COLUMN closed_as text,
  ADD CONSTRAINT conversations_closed_as CHECK (closed_as IN ('agreed', 'readOnly')),
  ADD CONSTRAINT conversations_closed_whole CHECK ((closed_at IS NULL) = (closed_as IS NULL));
COMMENT ON COLUMN conversations.closed_at IS
  '0447: when this chat closed with its advert (the deal''s answered_at, the project''s completed_at or cancelled_at, the withdrawal''s deleted_at, or the advert''s updated_at when it was closed by hand). NULL while it is open. Written by advert_chats_sync and conversations_born_closed only.';
COMMENT ON COLUMN conversations.closed_as IS
  '0447: agreed (the pair who agreed on the advert: closed, and still writable) or readOnly (everyone else who contacted it); NULL while the advert is open. A stored cache of advert_closure(), kept true by advert_chats_sync.';

-- A PEOPLE CHAT NEVER CLOSES (the owner, 13 Nov 2026, first-hand, ~18:38: «if a user chatted another user out of any project good or
-- property they have to have a normal chat like any normal chat»). A chat about no property, good or project (the pair's general
-- thread, and a sponsored ad's, which Q4 keeps open «not for now») is never closed and never read-only, by the row itself and not
-- only by what the sync happens to touch. With conversations_closed_whole it bars closed_as there too. `advert_kind IS NOT NULL` is
-- written out because a CHECK passes on NULL: `NULL IN (…)` is NULL, and `false OR NULL` would have let a general chat be marked.
ALTER TABLE conversations ADD CONSTRAINT conversations_people_never_close
  CHECK (closed_at IS NULL OR (advert_kind IS NOT NULL AND advert_kind IN ('property', 'listing', 'request')));
COMMENT ON CONSTRAINT conversations_people_never_close ON conversations IS
  '0447: a chat about no property, good or project (a general chat, a sponsored ad''s) is never closed: «if a user chatted another user out of any project good or property they have to have a normal chat like any normal chat» (the owner, 13 Nov 2026); sponsored ads: «4-not for now» (Q4).';

-- The app reads both by name (app_hide_cols took the table grant in 0140: a column added since is readable by nobody until it is
-- named) and writes neither: they are the sync's. The worker and analytics read no conversation (0332).
GRANT SELECT (closed_at, closed_as) ON conversations TO mokawlon_app;
SELECT app_lock_cols('conversations', ARRAY[
  'id', 'party_low', 'party_high', 'project_summary', 'request_id', 'legacy_key',
  'created_at', 'last_message_text', 'last_message_at', 'last_message_sender',
  'unread_low', 'unread_high', 'read_low_at', 'read_high_at', 'advert_kind', 'advert_id',
  'closed_at', 'closed_as'], '{}');

-- THE QUERY THIS SERVES: advert_chats_sync's `… FROM conversations WHERE advert_kind = $1 AND advert_id = $2` (a close, a reopen, the
-- backfill) and the invariant's read per advert. Partial: a general chat is about no advert. `advert_id` never changes after the
-- insert, so a message's UPDATE of the row does not touch it.
CREATE INDEX conversations_about ON conversations (advert_kind, advert_id) WHERE advert_id IS NOT NULL;

-- The views carry the mark, at the end, which is what CREATE OR REPLACE allows; `chat_threads_open` is restated so its `t.*` takes it
-- up. Both keep security_invoker (restated: a CREATE OR REPLACE without it would drop it) and their grants.
CREATE OR REPLACE VIEW chat_threads WITH (security_invoker = true) AS
  SELECT c.id, c.party_low, c.party_high, c.project_summary, c.request_id,
         c.last_message_text, c.last_message_at, c.last_message_sender,
         c.unread_low, c.unread_high, c.created_at,
         -- A deleted party shows blank, as the blanked row used to make it (0210).
         CASE WHEN lo.deleted_at IS NULL THEN lo.name ELSE '' END AS name_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.name ELSE '' END AS name_high,
         CASE WHEN lo.deleted_at IS NULL THEN lo.image_url ELSE '' END AS image_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.image_url ELSE '' END AS image_high,
         c.advert_kind, c.advert_id,
         -- 0442: that party deleted their account. Blank alone is not gone: a live account can have no name.
         lo.deleted_at IS NOT NULL AS gone_low,
         hi.deleted_at IS NOT NULL AS gone_high,
         -- 0447: the chat closed with its advert, and for whom it stays writable.
         c.closed_at, c.closed_as
    FROM conversations c
    JOIN accounts lo ON lo.id = c.party_low
    JOIN accounts hi ON hi.id = c.party_high;
CREATE OR REPLACE VIEW chat_threads_open WITH (security_invoker = true) AS
  SELECT t.* FROM chat_threads t
   WHERE NOT blocked_between(t.party_low, t.party_high);

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The listing twin of 0424: the confirmed deal that sold a good, until the good is put back on sale
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listing_deals ADD COLUMN reopened_at timestamptz;
ALTER TABLE listing_deals ADD CONSTRAINT listing_deals_reopened_confirmed CHECK (reopened_at IS NULL OR state = 'confirmed');
COMMENT ON COLUMN listing_deals.reopened_at IS
  '0447: when the good this confirmed deal sold was put back on sale (left deal_status sold). NULL while the deal is what keeps it sold, and then its two people are the pair who agreed (advert_closure). The twin of property_deals.reopened_at (0424).';

-- What is already there, by 0424's method: a confirmed deal stops selling its good when the good is no longer sold, or when a later
-- confirmed deal sold it again. The time is unknown for those rows, so they take the migration's.
UPDATE listing_deals d SET reopened_at = now()
 WHERE d.state = 'confirmed' AND d.reopened_at IS NULL
   AND (NOT EXISTS (SELECT 1 FROM listings l WHERE l.id = d.listing_id AND l.deal_status = 'sold')
        OR EXISTS (SELECT 1 FROM listing_deals n
                    WHERE n.listing_id = d.listing_id AND n.state = 'confirmed'
                      AND (n.answered_at, n.id) > (d.answered_at, d.id)));

CREATE FUNCTION trg_listings_reopen_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE listing_deals SET reopened_at = now()
   WHERE listing_id = NEW.id AND state = 'confirmed' AND reopened_at IS NULL;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_listings_reopen_deals() IS
  '0447: a good that left deal_status sold marks the confirmed deal that had sold it as reopened, so its two people are no longer the pair who agreed (advert_closure). The twin of trg_properties_reopen_deals (0424). Fired by listings_reopen_deals; tells nobody.';
REVOKE ALL ON FUNCTION trg_listings_reopen_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Immediate, as 0424's is: the sync at COMMIT reads the mark this writes.
CREATE TRIGGER listings_reopen_deals
  AFTER UPDATE ON listings
  FOR EACH ROW
  WHEN (OLD.deal_status = 'sold' AND NEW.deal_status IS DISTINCT FROM 'sold')
  EXECUTE FUNCTION trg_listings_reopen_deals();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The rule
-- ---------------------------------------------------------------------------------------------------------------------------------
-- Not a definer, as conversation_advert_label (0439): reached only from the sync and the born-closed trigger, both definers owned by
-- the owner, so it reads as the owner; no other role may execute it.
CREATE FUNCTION advert_closure(p_kind text, p_advert uuid,
                               OUT closed boolean, OUT since timestamptz, OUT agreed_low uuid, OUT agreed_high uuid)
LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE st text; gone timestamptz; touched timestamptz; done timestamptz; cancelled timestamptz;
        withdrawn boolean; a uuid; b uuid; answered timestamptz;
BEGIN
  closed := false;
  -- No kind or no advert is nothing to close (a general chat's kind is NULL).
  IF p_kind IS NULL OR p_advert IS NULL THEN RETURN; END IF;
  IF p_kind = 'property' THEN
    SELECT p.deal_status::text, p.deleted_at, p.updated_at INTO st, gone, touched FROM properties p WHERE p.id = p_advert;
    IF NOT FOUND THEN RETURN; END IF;
    withdrawn := gone IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM reports r
       WHERE r.kind = 'property' AND r.content_id = p_advert AND r.took_down AND r.took_down_at = gone);
    closed := st = 'closed' OR withdrawn;
    IF NOT closed THEN RETURN; END IF;
    SELECT d.owner_id, d.taker_id, d.answered_at INTO a, b, answered
      FROM property_deals d
     WHERE d.property_id = p_advert AND d.state = 'confirmed' AND d.reopened_at IS NULL
     ORDER BY d.answered_at DESC, d.id DESC LIMIT 1;
    since := CASE WHEN answered IS NOT NULL THEN answered WHEN st = 'closed' THEN touched ELSE gone END;
  ELSIF p_kind = 'listing' THEN
    SELECT l.deal_status::text, l.deleted_at, l.updated_at INTO st, gone, touched FROM listings l WHERE l.id = p_advert;
    IF NOT FOUND THEN RETURN; END IF;
    withdrawn := gone IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM reports r
       WHERE r.kind = 'good' AND r.content_id = p_advert AND r.took_down AND r.took_down_at = gone);
    closed := st = 'sold' OR withdrawn;
    IF NOT closed THEN RETURN; END IF;
    SELECT d.owner_id, d.taker_id, d.answered_at INTO a, b, answered
      FROM listing_deals d
     WHERE d.listing_id = p_advert AND d.state = 'confirmed' AND d.reopened_at IS NULL
     ORDER BY d.answered_at DESC, d.id DESC LIMIT 1;
    since := CASE WHEN answered IS NOT NULL THEN answered WHEN st = 'sold' THEN touched ELSE gone END;
  ELSIF p_kind = 'request' THEN
    SELECT q.status::text, q.deleted_at, q.updated_at, q.completed_at, q.cancelled_at
      INTO st, gone, touched, done, cancelled
      FROM requests q WHERE q.id = p_advert;
    IF NOT FOUND THEN RETURN; END IF;
    withdrawn := gone IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM reports r
       WHERE r.kind = 'askedService' AND r.content_id = p_advert AND r.took_down AND r.took_down_at = gone);
    closed := st IN ('completed', 'closed') OR withdrawn;
    IF NOT closed THEN RETURN; END IF;
    -- HIRED in D2's sense: in force or finished, or ended by the project's own cancel (the same stamp, request_cancel's one now()).
    SELECT e.customer_id, e.contractor_id INTO a, b
      FROM engagements e
     WHERE e.request_id = p_advert AND (e.cancelled_at IS NULL OR e.cancelled_at = cancelled)
     ORDER BY e.hired_at DESC, e.id DESC LIMIT 1;
    since := CASE WHEN st = 'completed' THEN coalesce(done, touched)
                  WHEN cancelled IS NOT NULL THEN cancelled
                  WHEN st = 'closed' THEN touched
                  ELSE gone END;
  ELSE
    -- A sponsored ad's chat (owner, 13 Nov: «4-not for now») and a general chat never close.
    RETURN;
  END IF;
  IF a IS NOT NULL AND b IS NOT NULL THEN
    agreed_low := least(a, b); agreed_high := greatest(a, b);
  END IF;
END $$;
COMMENT ON FUNCTION advert_closure(text, uuid) IS
  '0447: the ONE rule of a closed chat. Whether the advert (property, listing or request) is closed, since when, and the pair who agreed on it (least, greatest), or none. Read from the advert''s own table. Called by advert_chats_sync and conversations_born_closed.';
REVOKE ALL ON FUNCTION advert_closure(text, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The sync
-- ---------------------------------------------------------------------------------------------------------------------------------
-- `p_tell DEFAULT NULL`, and NULL tells: only a deliberate false (the backfill's) is silent. A DEFAULT NULL is the declaration that
-- NULL is the omitted answer (0387's reason for report_resolve's p_takedown): the null probe holds a NULL against an omitted value,
-- and a notice written with a fresh id each time would read as two different acts.
CREATE FUNCTION advert_chats_sync(p_kind text, p_advert uuid, p_tell boolean DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; owner_ uuid; owner_left boolean; since_now uuid; marked integer;
BEGIN
  IF p_kind IS NULL OR p_advert IS NULL OR p_kind NOT IN ('property', 'listing', 'request') THEN RETURN 0; END IF;
  SELECT * INTO c FROM advert_closure(p_kind, p_advert);
  owner_ := CASE p_kind
              WHEN 'property' THEN (SELECT p.owner_id FROM properties p WHERE p.id = p_advert)
              WHEN 'listing'  THEN (SELECT l.owner_id FROM listings l WHERE l.id = p_advert)
              WHEN 'request'  THEN (SELECT q.customer_id FROM requests q WHERE q.id = p_advert)
            END;
  -- The leaver rule (0442): read here, at COMMIT, after account_delete has marked the account.
  owner_left := EXISTS (SELECT 1 FROM accounts o WHERE o.id = owner_ AND o.deleted_at IS NOT NULL);
  -- The smallest id a notice written in this transaction can carry (uuidv7: its first 48 bits are the millisecond it was made, at or
  -- after now()), so "already told in this transaction" reads that person's newest notices through notifications_inbox, not all.
  since_now := (lpad(to_hex(floor(extract(epoch FROM now()) * 1000)::bigint), 12, '0') || repeat('0', 20))::uuid;
  WITH want AS (
    SELECT v.id, v.closed_as AS was,
           CASE WHEN NOT c.closed THEN NULL
                WHEN v.party_low = c.agreed_low AND v.party_high = c.agreed_high THEN 'agreed'
                ELSE 'readOnly' END AS now_as
      FROM conversations v
     WHERE v.advert_kind = p_kind AND v.advert_id = p_advert
  ), changed AS (
    UPDATE conversations x
       SET closed_as = w.now_as,
           closed_at = CASE WHEN w.now_as IS NULL THEN NULL ELSE coalesce(x.closed_at, c.since, now()) END
      FROM want w
     WHERE x.id = w.id AND x.closed_as IS DISTINCT FROM w.now_as
    RETURNING x.party_low, x.party_high, x.project_summary, w.now_as
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT t.who, 'system'::notification_type,
           CASE WHEN t.now_as IS NULL
                THEN CASE WHEN p_kind = 'request' THEN 'أُعيد فتح المشروع' ELSE 'أُعيد فتح الإعلان' END
                ELSE CASE WHEN p_kind = 'request' THEN 'تم إغلاق المشروع' ELSE 'تم إغلاق الإعلان' END END,
           CASE WHEN p_kind = 'request' THEN 'المشروع' ELSE 'الإعلان' END
             || CASE WHEN t.label = '' THEN '' ELSE ' «' || t.label || '»' END
             || CASE WHEN t.now_as IS NULL THEN ' الذي تواصلت بشأنه متاح من جديد، ويمكنك متابعة المحادثة.'
                     ELSE ' الذي تواصلت بشأنه لم يعد متاحًا، وأُغلقت المحادثة بشأنه.' END,
           CASE WHEN t.now_as IS NULL THEN 'myChats' ELSE 'myClosedChats' END::notification_place,
           true
      FROM (SELECT CASE WHEN ch.party_low = owner_ THEN ch.party_high WHEN ch.party_high = owner_ THEN ch.party_low END AS who,
                   ch.party_low, ch.party_high, ch.now_as,
                   coalesce(left(app_trim(regexp_replace(ch.project_summary, '[[:space:]]+', ' ', 'g')), 40), '') AS label
              FROM changed ch
             -- Into 'agreed': the pair's own agreement told them.
             WHERE ch.now_as IS DISTINCT FROM 'agreed') t
      JOIN accounts a ON a.id = t.who AND a.deleted_at IS NULL
     -- NULL (the default) tells; only the backfill's false does not.
     WHERE p_tell IS NOT FALSE
       AND NOT app_is_etl()
       AND NOT owner_left
       AND t.who IS DISTINCT FROM app_account_id()
       AND NOT EXISTS (SELECT 1 FROM blocks k
                        WHERE (k.blocker_id = t.party_low AND k.blocked_id = t.party_high)
                           OR (k.blocker_id = t.party_high AND k.blocked_id = t.party_low))
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = t.who AND n.id >= since_now AND n.created_at = now())
    RETURNING 1
  )
  SELECT count(*)::int INTO marked FROM changed;
  RETURN marked;
END $$;
COMMENT ON FUNCTION advert_chats_sync(text, uuid, boolean) IS
  '0447: marks every chat about one advert from advert_closure (agreed, readOnly, or open again) and tells the party who is not the owner, by the system: «تم إغلاق …» opening myClosedChats, «أُعيد فتح …» opening myChats. Not the actor, the owner, the pair into agreed, a deleted account, the ETL, a blocked pair, anyone already told in this transaction, nor anyone once the owner has left; nobody at all when p_tell is false (NULL, the default, tells). Never raises. Returns how many chats it marked. Called at COMMIT by the *_chats_follow triggers, and by 0447''s backfill with p_tell false.';
REVOKE ALL ON FUNCTION advert_chats_sync(text, uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- At COMMIT: the three advert tables
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION trg_advert_chats_follow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM advert_chats_sync(CASE TG_TABLE_NAME WHEN 'properties' THEN 'property' WHEN 'listings' THEN 'listing'
                                               WHEN 'requests' THEN 'request' END, NEW.id);
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_advert_chats_follow() IS
  '0447: at COMMIT of a transaction that moved an advert''s deal_status, status or deleted_at, marks its chats and tells their people (advert_chats_sync). Fired by properties_chats_follow, listings_chats_follow and requests_chats_follow, DEFERRABLE INITIALLY DEFERRED.';
REVOKE ALL ON FUNCTION trg_advert_chats_follow() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- No `UPDATE OF` list: the WHEN is the guard (0396's reason: a BEFORE trigger's change is not in the list). Evaluated when the row
-- moves; the function runs at COMMIT, once per row moved, and the sync reads the final state each time.
CREATE CONSTRAINT TRIGGER properties_chats_follow
  AFTER UPDATE ON properties
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD.deal_status IS DISTINCT FROM NEW.deal_status OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION trg_advert_chats_follow();
CREATE CONSTRAINT TRIGGER listings_chats_follow
  AFTER UPDATE ON listings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD.deal_status IS DISTINCT FROM NEW.deal_status OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION trg_advert_chats_follow();
CREATE CONSTRAINT TRIGGER requests_chats_follow
  AFTER UPDATE ON requests
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION trg_advert_chats_follow();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Born closed
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION trg_conversation_born_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record;
BEGIN
  -- The advert's row FOR SHARE first: a closer still open is waited for, and what it committed is read (the header).
  IF NEW.advert_kind = 'property' THEN
    PERFORM 1 FROM properties WHERE id = NEW.advert_id FOR SHARE;
  ELSIF NEW.advert_kind = 'listing' THEN
    PERFORM 1 FROM listings WHERE id = NEW.advert_id FOR SHARE;
  ELSIF NEW.advert_kind = 'request' THEN
    PERFORM 1 FROM requests WHERE id = NEW.advert_id FOR SHARE;
  END IF;
  SELECT * INTO c FROM advert_closure(NEW.advert_kind, NEW.advert_id);
  IF c.closed THEN
    NEW.closed_as := CASE WHEN NEW.party_low = c.agreed_low AND NEW.party_high = c.agreed_high THEN 'agreed' ELSE 'readOnly' END;
    NEW.closed_at := coalesce(c.since, now());
  ELSE
    NEW.closed_as := NULL;
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_conversation_born_closed() IS
  '0447: a chat opened about a property, a good or a project is marked from advert_closure as it is inserted, after the advert''s row is taken FOR SHARE, so a chat opened while its advert closes is never left open. Tells nobody. Fired by conversations_born_closed.';
REVOKE ALL ON FUNCTION trg_conversation_born_closed() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER conversations_born_closed
  BEFORE INSERT ON conversations
  FOR EACH ROW
  WHEN (NEW.advert_kind IN ('property', 'listing', 'request'))
  EXECUTE FUNCTION trg_conversation_born_closed();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The backfill: every advert a chat is about, through the sync itself, telling nobody
-- ---------------------------------------------------------------------------------------------------------------------------------
SELECT advert_chats_sync(a.advert_kind, a.advert_id, false)
  FROM (SELECT DISTINCT advert_kind, advert_id FROM conversations
         WHERE advert_kind IN ('property', 'listing', 'request')) a;
